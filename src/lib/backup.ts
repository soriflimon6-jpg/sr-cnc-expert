// Backup export / restore (Phase 4). Shared by the Admin backup endpoints
// and by the Admin backup-restore upload kind.
// SECURITY: the dump NEVER contains password_hash (users) or admin_pin_hash
// (settings), and restore strips those keys even if a hand-edited dump
// contains them. user_files are exported as metadata only — no BLOBs — and
// restore never writes file data.
// RESTORE SEMANTICS: INSERT ... ON CONFLICT(pk) DO UPDATE SET <only the
// columns present in the row>. This is idempotent AND safe: unlike
// INSERT OR REPLACE it never DELETEs the old row, so it cannot cascade away
// live sessions / unlocks, and it never nulls a column the dump does not
// contain (e.g. users.password_hash, which is absent from the dump by
// construction, stays untouched on the live account).
import type { Env } from './env';

export const BACKUP_VERSION = 1;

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
  return {
    app: 'SR CNC EXPERT',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    tables,
  };
}

export interface RestoreResult {
  ok: boolean;
  counts: Record<string, number>;
  skippedTables: string[];
  strippedSecrets: number;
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
  }
  return { ok: true, counts, skippedTables, strippedSecrets };
}
