// Backup export / restore (Phase 4, BLOB support added Phase 6).
// Shared by the Admin backup endpoints and by the Admin backup-restore
// upload kind.
// SECURITY: the dump NEVER contains password_hash (users) or admin_pin_hash
// (settings), and restore strips those keys even if a hand-edited dump
// contains them.
// FILE BLOBS: user_files rows are exported as metadata in `tables` AND
// their contents are included in `files` as base64 — with guards: a file
// over 5 MB each, or past a 25 MB total BLOB cap, is NOT embedded; it is
// listed in `excludedFiles` with its metadata + reason, and restore
// reports it as skipped (never silently dropped). Restore writes back
// exactly the bytes that are present and reports what was skipped.
// RESTORE SEMANTICS: INSERT ... ON CONFLICT(pk) DO UPDATE SET <only the
// columns present in the row>. This is idempotent AND safe: unlike
// INSERT OR REPLACE it never DELETEs the old row, so it cannot cascade away
// live sessions / unlocks, and it never nulls a column the dump does not
// contain (e.g. users.password_hash, which is absent from the dump by
// construction, stays untouched on the live account).
import type { Env } from './env';

export const BACKUP_VERSION = 2;

// File-BLOB guards for backup export/restore (see header comment).
export const BACKUP_FILE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB per file
export const BACKUP_BLOBS_TOTAL_MAX_BYTES = 25 * 1024 * 1024; // 25 MB of BLOB data per backup

const COLUMNS: Record<string, string[]> = {
  users: ['id', 'email', 'username', 'display_name', 'phone', 'is_admin', 'created_at', 'updated_at'],
  designs: [
    'id', 'slug', 'name_bn', 'name_en', 'category', 'category_bn', 'category_en',
    'source_file', 'source_sha256', 'units', 'bounds_json', 'entity_counts_json',
    'geometry_json', 'parent_id', 'material', 'thickness', 'validation_json',
    'license_info', 'visibility', 'created_at', 'updated_at', 'provenance',
  ],
  knowledge: [
    'id', 'title', 'skill', 'source_type', 'source_url', 'source_title',
    'status', 'provenance', 'notes', 'created_by', 'created_at', 'updated_at',
  ],
  learned_designs: ['id', 'design_id', 'learned_from', 'ratios_json', 'created_at'],
  teaching_materials: ['id', 'title', 'url', 'skill', 'status', 'created_by', 'created_at'],
  projects: ['id', 'user_id', 'design_id', 'name', 'dimensions_json', 'status', 'created_at', 'updated_at'],
  upload_requests: ['id', 'user_id', 'reason', 'status', 'decided_by', 'created_at', 'decided_at'],
  activity: ['id', 'user_id', 'action', 'detail_json', 'created_at'],
  settings: ['key', 'value'],
  user_files: [
    'id', 'user_id', 'kind', 'filename', 'mime', 'size_bytes',
    'design_id', 'visibility', 'created_at', 'metadata_json',
  ],
};

export const BACKUP_TABLES = Object.keys(COLUMNS);

const PRIMARY_KEY: Record<string, string> = {
  users: 'id',
  designs: 'id',
  knowledge: 'id',
  learned_designs: 'id',
  teaching_materials: 'id',
  projects: 'id',
  upload_requests: 'id',
  activity: 'id',
  settings: 'key',
  user_files: 'id',
};

export interface BackupDump {
  app: string;
  version: number;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
  /** File contents present in this backup (base64). user_files metadata lives in tables. */
  files?: { id: string; dataBase64: string }[];
  /** Files whose contents were NOT embedded (over the guards), with metadata + reason. */
  excludedFiles?: { id: string; filename: string; sizeBytes: number; reason: string }[];
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function exportBackup(env: Env): Promise<BackupDump> {
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const table of BACKUP_TABLES) {
    const cols = COLUMNS[table].join(', ');
    const { results } = await env.DB.prepare(`SELECT ${cols} FROM ${table}`).all();
    tables[table] = (results ?? []) as Record<string, unknown>[];
  }
  // users: password_hash is excluded by the column list above by construction.
  // settings: drop the admin_pin_hash row even though the column list is safe.
  tables.settings = (tables.settings ?? []).filter((r) => r.key !== 'admin_pin_hash');
  // File BLOBs, with the per-file (5 MB) and total (25 MB) guards.
  const files: { id: string; dataBase64: string }[] = [];
  const excludedFiles: { id: string; filename: string; sizeBytes: number; reason: string }[] = [];
  const { results: fileRows } = await env.DB.prepare(
    'SELECT id, filename, size_bytes, data FROM user_files',
  ).all();
  let blobTotal = 0;
  for (const r of (fileRows ?? []) as Record<string, unknown>[]) {
    const id = String(r.id);
    const filename = String(r.filename ?? '');
    const data = r.data as ArrayBuffer | Uint8Array | null;
    const sizeBytes = typeof r.size_bytes === 'number' ? r.size_bytes : data ? (data as ArrayBuffer).byteLength : 0;
    if (!data || sizeBytes === 0) {
      excludedFiles.push({ id, filename, sizeBytes, reason: 'file has no stored data' });
      continue;
    }
    if (sizeBytes > BACKUP_FILE_MAX_BYTES) {
      excludedFiles.push({ id, filename, sizeBytes, reason: `file over the ${BACKUP_FILE_MAX_BYTES / 1048576} MB per-file backup limit` });
      continue;
    }
    if (blobTotal + sizeBytes > BACKUP_BLOBS_TOTAL_MAX_BYTES) {
      excludedFiles.push({ id, filename, sizeBytes, reason: `backup file-data cap of ${BACKUP_BLOBS_TOTAL_MAX_BYTES / 1048576} MB reached` });
      continue;
    }
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data as ArrayBuffer);
    files.push({ id, dataBase64: bytesToBase64(bytes) });
    blobTotal += sizeBytes;
  }
  return {
    app: 'SR CNC EXPERT',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    tables,
    files,
    excludedFiles,
  };
}

export interface RestoreResult {
  ok: boolean;
  counts: Record<string, number>;
  skippedTables: string[];
  strippedSecrets: number;
  /** File BLOBs whose bytes were written back. */
  restoredFiles: number;
  /** Files present in the dump manifest but NOT restored, with reasons. */
  skippedFiles: { id: string; reason: string }[];
}

/** Validate + restore a dump. Returns per-table row counts. Throws on bad shape. */
export async function restoreBackup(env: Env, dump: unknown): Promise<RestoreResult> {
  if (!dump || typeof dump !== 'object') throw new Error('Backup must be a JSON object.');
  const d = dump as { tables?: unknown };
  if (!d.tables || typeof d.tables !== 'object' || Array.isArray(d.tables)) {
    throw new Error('Backup has no "tables" object.');
  }
  const tables = d.tables as Record<string, unknown>;
  const counts: Record<string, number> = {};
  const skippedTables: string[] = [];
  let strippedSecrets = 0;
  const restoredUserFileIds = new Set<string>();

  for (const [table, rowsRaw] of Object.entries(tables)) {
    if (!(table in COLUMNS)) {
      skippedTables.push(table);
      continue;
    }
    if (!Array.isArray(rowsRaw)) throw new Error(`Table "${table}" must be an array of rows.`);
    const allowed = COLUMNS[table];
    const pk = PRIMARY_KEY[table];
    const stmts: D1PreparedStatement[] = [];
    let count = 0;
    for (const rowRaw of rowsRaw) {
      if (!rowRaw || typeof rowRaw !== 'object' || Array.isArray(rowRaw)) {
        throw new Error(`Table "${table}" has a row that is not an object.`);
      }
      const row = rowRaw as Record<string, unknown>;
      if ('password_hash' in row || 'admin_pin_hash' in row) strippedSecrets += 1;
      if (!(pk in row) || row[pk] === null || row[pk] === undefined || row[pk] === '') continue;
      // Only the columns present in the row are written; anything absent
      // (e.g. password_hash) is left exactly as it is on the live row.
      const cols = Object.keys(row).filter((c) => allowed.includes(c) && c !== pk);
      const allCols = [pk, ...cols];
      const placeholders = allCols.map(() => '?').join(', ');
      const values = allCols.map((c) => {
        const v = row[c];
        if (v === undefined) return null;
        if (v === null || typeof v === 'string' || typeof v === 'number') return v;
        return JSON.stringify(v);
      });
      const upsert =
        cols.length > 0
          ? `INSERT INTO ${table} (${allCols.join(', ')}) VALUES (${placeholders}) ON CONFLICT(${pk}) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}`
          : `INSERT OR IGNORE INTO ${table} (${pk}) VALUES (?)`;
      stmts.push(env.DB.prepare(upsert).bind(...values));
      count += 1;
      // D1 batch: flush in chunks so a big restore never exceeds batch limits.
      if (stmts.length >= 50) {
        await env.DB.batch(stmts.splice(0, stmts.length));
      }
    }
    if (stmts.length > 0) await env.DB.batch(stmts);
    counts[table] = count;
    if (table === 'user_files') {
      for (const rowRaw of rowsRaw as Record<string, unknown>[]) {
        if (rowRaw && typeof rowRaw === 'object' && typeof rowRaw[pk] === 'string') {
          restoredUserFileIds.add(rowRaw[pk] as string);
        }
      }
    }
  }
  // ---- File BLOBs: write back the bytes that are present in the dump. ---
  // v1 dumps have no `files` array (metadata-only) — nothing to restore,
  // and that is reported, not hidden: every manifest exclusion is listed.
  let restoredFiles = 0;
  const skippedFiles: { id: string; reason: string }[] = [];
  const dumpFiles = (d as { files?: unknown }).files;
  if (Array.isArray(dumpFiles)) {
    let blobTotal = 0;
    for (const fRaw of dumpFiles) {
      const f = fRaw as { id?: unknown; dataBase64?: unknown };
      const id = typeof f?.id === 'string' ? f.id : '';
      if (!id || typeof f?.dataBase64 !== 'string') {
        skippedFiles.push({ id, reason: 'malformed file entry in backup' });
        continue;
      }
      if (!restoredUserFileIds.has(id)) {
        skippedFiles.push({ id, reason: 'no user_files metadata row for this file in the backup' });
        continue;
      }
      let bytes: Uint8Array;
      try {
        bytes = base64ToBytes(f.dataBase64);
      } catch {
        skippedFiles.push({ id, reason: 'file data is not valid base64' });
        continue;
      }
      if (bytes.length > BACKUP_FILE_MAX_BYTES) {
        skippedFiles.push({ id, reason: `file over the ${BACKUP_FILE_MAX_BYTES / 1048576} MB per-file backup limit` });
        continue;
      }
      if (blobTotal + bytes.length > BACKUP_BLOBS_TOTAL_MAX_BYTES) {
        skippedFiles.push({ id, reason: `backup file-data cap of ${BACKUP_BLOBS_TOTAL_MAX_BYTES / 1048576} MB reached` });
        continue;
      }
      await env.DB.prepare('UPDATE user_files SET data = ? WHERE id = ?').bind(bytes, id).run();
      blobTotal += bytes.length;
      restoredFiles += 1;
    }
  }
  // Files the export manifest says were excluded (over the guards / no
  // data) are reported as skipped so the Admin sees exactly what did NOT
  // come back — never silently dropped.
  const excluded = (d as { excludedFiles?: unknown }).excludedFiles;
  if (Array.isArray(excluded)) {
    for (const eRaw of excluded) {
      const e = eRaw as { id?: unknown; reason?: unknown };
      skippedFiles.push({
        id: typeof e?.id === 'string' ? e.id : '',
        reason: typeof e?.reason === 'string' ? e.reason : 'excluded from backup',
      });
    }
  }
  return { ok: true, counts, skippedTables, strippedSecrets, restoredFiles, skippedFiles };
}
