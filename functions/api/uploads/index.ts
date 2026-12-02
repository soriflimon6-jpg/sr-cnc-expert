import type { Env } from '../../../src/lib/env';
import { error, json, clientIp } from '../../../src/lib/env';
import { requireUser } from '../../../src/lib/auth';
import { newId } from '../../../src/lib/crypto';
import { UPLOAD_LIMITS, validateUploadFile } from '../../../src/lib/validation';
import { parseDxf, dxfToGeometry } from '../../../src/lib/dxf-parse';
import { isPhotoKind, parseStl, parseSvg, sniffBytes, LEARNING_SNIFF_ALLOWLIST } from '../../../src/lib/file-parse';
import { insertDesignRow, inferCategoryFromFilename, isValidCategory, newDesignId } from '../../../src/lib/catalog';
import { logActivity } from '../../../src/lib/activity';
import { tryLearnFromUpload } from '../../../src/lib/learn-bridge';
import { restoreBackup } from '../../../src/lib/backup';
import { checkRateLimit, pruneBuckets } from '../../../src/lib/rate-limit';

// Per-user upload quota (enforced server-side, before any file is stored):
//   max 50 files AND max 500 MB total per user (all kinds, all time).
//   Count quota -> 429, bytes quota -> 413, both with a clear message.
//   Admins included: the quota caps runaway BLOB growth in D1 for everyone.
// Per-user / per-IP upload rate limit: 10 uploads / 10 minutes per user,
// 30 uploads / 10 minutes per IP. NOTE: this reuses the in-memory
// rate-limit helpers — best-effort only, it does not survive across
// Workers isolates (same caveat as the export limiter; the quota above is
// the durable D1-backed guard).

// /api/uploads — multipart/form-data uploads (Phase 4).
//
// POST (Bearer required): fields: file (required), kind, category?
//   kind: 'design' | 'photo' | 'learning' | 'backup' (default 'design').
//   Admin: all kinds. 'design' (DXF/SVG/STL) is parsed and stored as a NEW
//     private designs row + a user_files row, then learnFromUpload() is
//     attempted (Phase 3 module; best-effort until it lands). 'photo' is a
//     recovery/reference image (file only). 'learning' is Admin-only teaching
//     material (file only). 'backup' (.json) is restored immediately via the
//     backup logic; (.zip) is stored only — zip restore is not available yet.
//   User (non-admin): ONLY complete design files (DXF/SVG/STL) as personal
//     storage (user_files kind 'personal-design' + a private designs row so
//     the file can be used in projects / generation / the Admin publish
//     queue). Photos are REJECTED with the Bengali message from
//     validation.ts (400). Other kinds -> 403.
//   Size limits + magic-byte sniffing are enforced server-side; an extension
//   that lies about the content is rejected.
// GET /api/uploads/mine (Bearer): the caller's own files (metadata only).
// File download lives in functions/api/uploads/[id]/download.ts.

const PHOTO_BN =
  'শুধুমাত্র সম্পূর্ণ ডিজাইন ফাইল (DXF, SVG বা STL) আপলোড করা যাবে। ছবি আপলোড করা যাবে না।';

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fileNameOf(file: File): string {
  return (file.name || 'upload').slice(0, 200);
}

function extOf(filename: string): string {
  const i = filename.toLowerCase().lastIndexOf('.');
  return i >= 0 ? filename.toLowerCase().slice(i) : '';
}

export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;
  const { env } = context;
  const user = checked.user;

  // ---- Upload rate limit (per user + per IP, in-memory, best-effort) ----
  pruneBuckets();
  const ip = clientIp(context.request);
  const rlUser = checkRateLimit(`upload:user:${user.id}`, 10, 600);
  if (!rlUser.allowed) {
    return error(
      `Too many uploads. Try again in ${rlUser.retryAfterSeconds ?? 600} seconds.`,
      `অনেক বেশি আপলোড হয়েছে। ${rlUser.retryAfterSeconds ?? 600} সেকেন্ড পরে আবার চেষ্টা করুন।`,
      429,
    );
  }
  const rlIp = checkRateLimit(`upload:ip:${ip}`, 30, 600);
  if (!rlIp.allowed) {
    return error(
      `Too many uploads from this network. Try again in ${rlIp.retryAfterSeconds ?? 600} seconds.`,
      `এই নেটওয়ার্ক থেকে অনেক বেশি আপলোড হয়েছে। ${rlIp.retryAfterSeconds ?? 600} সেকেন্ড পরে আবার চেষ্টা করুন।`,
      429,
    );
  }

  // ---- Per-user quota: max 50 files / 500 MB total (D1-backed) ----------
  const MAX_FILES_PER_USER = 50;
  const MAX_BYTES_PER_USER = 500 * 1024 * 1024;
  const quota = await env.DB.prepare(
    'SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes), 0) AS total FROM user_files WHERE user_id = ?',
  )
    .bind(user.id)
    .first<{ n: number; total: number }>();
  const usedFiles = quota?.n ?? 0;
  const usedBytes = quota?.total ?? 0;
  if (usedFiles >= MAX_FILES_PER_USER) {
    return error(
      `Upload quota reached: you already have ${usedFiles} files (max ${MAX_FILES_PER_USER}). Delete an old file or ask the Admin for help.`,
      `আপলোডের সীমা শেষ: আপনার ${usedFiles}টি ফাইল আছে (সর্বোচ্চ ${MAX_FILES_PER_USER}টি)। পুরোনো ফাইল মুছে ফেলুন বা অ্যাডমিনকে জানান।`,
      429,
    );
  }

  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return error('Upload must be multipart/form-data.', 'আপলোড multipart/form-data হতে হবে।', 400);
  }
  const file = form.get('file');
  if (!file || typeof file !== 'object' || typeof (file as File).arrayBuffer !== 'function') {
    return error('No file uploaded.', 'কোনো ফাইল আপলোড করা হয়নি।', 400);
  }
  const f = file as File;
  const filename = fileNameOf(f);
  const ext = extOf(filename);
  const kindRaw = String(form.get('kind') ?? 'design').trim().toLowerCase();
  const kind = ['design', 'photo', 'learning', 'backup'].includes(kindRaw) ? kindRaw : 'design';
  const categoryRaw = String(form.get('category') ?? '').trim().toLowerCase();
  const category = isValidCategory(categoryRaw) ? categoryRaw : inferCategoryFromFilename(filename);

  // ---- Role gate: users may only upload design files --------------------
  if (!user.isAdmin) {
    if (kind !== 'design') {
      return error(
        'Only the Admin can upload this kind of file.',
        'এই ধরনের ফাইল শুধুমাত্র অ্যাডমিন আপলোড করতে পারবেন।',
        403,
      );
    }
    const v = validateUploadFile('customer', filename, f.size);
    if (!v.ok) return error(v.reason ?? 'Upload rejected.', v.reasonBn ?? PHOTO_BN, 400);
  } else {
    const v = validateUploadFile('admin', filename, f.size);
    if (!v.ok) return error(v.reason ?? 'Upload rejected.', v.reasonBn ?? 'ফাইলটি অনুমোদিত নয়।', 400);
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await f.arrayBuffer());
  } catch {
    return error('Could not read the uploaded file.', 'ফাইলটি পড়া যায়নি।', 400);
  }
  if (bytes.length === 0) {
    return error('The uploaded file is empty.', 'ফাইলটি খালি।', 400);
  }
  if (bytes.length > UPLOAD_LIMITS.ADMIN_MAX_BYTES) {
    return error('File is larger than 200 MB.', 'ফাইলটি ২০০ MB-এর বেশি।', 400);
  }
  // Bytes quota: this file must fit inside the user's remaining 500 MB.
  if (usedBytes + bytes.length > MAX_BYTES_PER_USER) {
    return error(
      `Upload quota reached: this file would exceed your 500 MB total storage (used ${Math.round(usedBytes / 1048576)} MB). Delete an old file or ask the Admin for help.`,
      `আপলোডের সীমা শেষ: এই ফাইলসহ আপনার মোট ৫০০ MB ছাড়িয়ে যাবে (ব্যবহৃত ${Math.round(usedBytes / 1048576)} MB)। পুরোনো ফাইল মুছে ফেলুন বা অ্যাডমিনকে জানান।`,
      413,
    );
  }
  const sniffed = sniffBytes(bytes);

  // A photo is never a design file, whatever its extension claims.
  if (!user.isAdmin && isPhotoKind(sniffed)) {
    return error(
      'Customers may only upload a complete design file (DXF, SVG or STL). Photos are not accepted.',
      PHOTO_BN,
      400,
    );
  }

  // ---- Admin-only kinds: photo / learning / backup (file storage only) --
  if (user.isAdmin && kind === 'photo') {
    if (!isPhotoKind(sniffed)) {
      return error('That file is not a photo.', 'ফাইলটি ছবি নয়।', 400);
    }
    const id = newId();
    await env.DB.prepare(
      `INSERT INTO user_files (id, user_id, kind, filename, mime, size_bytes, data, visibility)
       VALUES (?, ?, 'photo', ?, ?, ?, ?, 'private')`,
    )
      .bind(id, user.id, filename, f.type || null, bytes.length, bytes)
      .run();
    await logActivity(env, user.id, 'upload.photo', { fileId: id, fileName: filename });
    return json(
      { ok: true, file: { id, filename, kind: 'photo', sizeBytes: bytes.length, designId: null } },
      201,
    );
  }

  if (user.isAdmin && kind === 'learning') {
    // Learning material is sniffed like every other kind: the extension
    // must match the real bytes (a JPEG renamed .pdf is rejected).
    const allowed = LEARNING_SNIFF_ALLOWLIST[ext];
    if (!allowed || !allowed.includes(sniffed)) {
      return error(
        `That file is not a real ${ext || 'learning'} file (contents do not match the extension).`,
        'ফাইলের ভেতরের তথ্য এক্সটেনশনের সঙ্গে মিলছে না — আসল ফাইল দিন।',
        400,
      );
    }
    const id = newId();
    await env.DB.prepare(
      `INSERT INTO user_files (id, user_id, kind, filename, mime, size_bytes, data, visibility)
       VALUES (?, ?, 'learning', ?, ?, ?, ?, 'private')`,
    )
      .bind(id, user.id, filename, f.type || null, bytes.length, bytes)
      .run();
    await logActivity(env, user.id, 'upload.learning', { fileId: id, fileName: filename });
    return json(
      { ok: true, file: { id, filename, kind: 'learning', sizeBytes: bytes.length, designId: null } },
      201,
    );
  }

  if (user.isAdmin && kind === 'backup') {
    if (ext === '.json') {
      let dump: unknown;
      try {
        dump = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        return error('Backup JSON is not valid JSON.', 'ব্যাকআপ JSON ঠিক নয়।', 400);
      }
      let restored;
      try {
        restored = await restoreBackup(env, dump);
      } catch (e) {
        return error(
          `Backup restore failed: ${e instanceof Error ? e.message : 'invalid backup'}`,
          'ব্যাকআপ পুনরুদ্ধার করা যায়নি — ফাইলের গঠন ঠিক নয়।',
          400,
        );
      }
      const id = newId();
      await env.DB.prepare(
        `INSERT INTO user_files (id, user_id, kind, filename, mime, size_bytes, data, visibility)
         VALUES (?, ?, 'backup', ?, ?, ?, ?, 'private')`,
      )
        .bind(id, user.id, filename, f.type || null, bytes.length, bytes)
        .run();
      await logActivity(env, user.id, 'backup.restored', { fileId: id, counts: restored.counts });
      return json({ ok: true, restored: restored.counts, skippedTables: restored.skippedTables, restoredFiles: restored.restoredFiles, skippedFiles: restored.skippedFiles, fileId: id }, 201);
    }
    if (ext === '.zip') {
      const id = newId();
      await env.DB.prepare(
        `INSERT INTO user_files (id, user_id, kind, filename, mime, size_bytes, data, visibility)
         VALUES (?, ?, 'backup', ?, ?, ?, ?, 'private')`,
      )
        .bind(id, user.id, filename, f.type || null, bytes.length, bytes)
        .run();
      await logActivity(env, user.id, 'upload.backup', { fileId: id, fileName: filename });
      return json(
        {
          ok: true,
          stored: true,
          file: { id, filename, kind: 'backup', sizeBytes: bytes.length, designId: null },
          message: 'Zip backup stored. Zip restore is not available yet — use a JSON backup to restore.',
          message_bn: 'জিপ ব্যাকআপ সংরক্ষিত হয়েছে। জিপ থেকে পুনরুদ্ধার এখনো আসেনি — পুনরুদ্ধারের জন্য JSON ব্যাকআপ ব্যবহার করুন।',
        },
        201,
      );
    }
    return error('Backup must be a .json or .zip file.', 'ব্যাকআপ .json বা .zip ফাইল হতে হবে।', 400);
  }

  // ---- Design files (Admin + User): parse -> private designs row ---------
  if (kind !== 'design') {
    return error('Unknown upload kind.', 'আপলোডের ধরন ঠিক নয়।', 400);
  }
  if (!['.dxf', '.svg', '.stl'].includes(ext)) {
    return error(
      'Design files must be DXF, SVG or STL.',
      'ডিজাইন ফাইল DXF, SVG বা STL হতে হবে।',
      400,
    );
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  let polylines: { closed: boolean; points: [number, number][] }[];
  let bounds: [number, number, number, number] | null;
  let counts: Record<string, number>;
  let units: 'unknown' | 'mm' | 'inch' = 'unknown';
  try {
    if (ext === '.dxf') {
      if (sniffed !== 'dxf') {
        return error('That file is not a real DXF file.', 'ফাইলটি আসল DXF নয়।', 400);
      }
      const parsed = parseDxf(text);
      polylines = parsed.polylines;
      bounds = parsed.bounds;
      counts = parsed.counts;
      units = parsed.units;
    } else if (ext === '.svg') {
      if (sniffed !== 'svg') {
        return error('That file is not a real SVG file.', 'ফাইলটি আসল SVG নয়।', 400);
      }
      const parsed = parseSvg(text);
      polylines = parsed.polylines;
      bounds = parsed.bounds;
      counts = parsed.counts;
    } else {
      if (sniffed !== 'stl-ascii' && sniffed !== 'stl-binary') {
        return error('That file is not a real STL file.', 'ফাইলটি আসল STL নয়।', 400);
      }
      const parsed = parseStl(bytes, sniffed);
      polylines = parsed.polylines;
      bounds = parsed.bounds;
      counts = parsed.counts;
    }
  } catch (e) {
    return error(
      `Could not parse this design file: ${e instanceof Error ? e.message : 'parse error'}`,
      'এই ডিজাইন ফাইলটি পড়া যায়নি — ফাইলটি নষ্ট বা অসমর্থিত হতে পারে।',
      400,
    );
  }
  if (!polylines.length || !bounds) {
    return error(
      'No geometry was found in this design file.',
      'এই ফাইলে কোনো জ্যামিতি পাওয়া যায়নি।',
      400,
    );
  }

  const designId = newDesignId();
  const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || designId;
  const geometry = { slug: designId, units, bounds, polylines };
  const sha = await sha256Bytes(bytes);
  await insertDesignRow(env, {
    id: designId,
    nameBn: `আপলোড: ${base}`,
    nameEn: `Upload: ${base}`,
    category,
    sourceFile: filename,
    sourceSha256: sha,
    units,
    bounds,
    entityCounts: counts,
    geometryJson: JSON.stringify(geometry),
    provenance: 'upload',
  });

  const fileKind = user.isAdmin ? 'design' : 'personal-design';
  const fileId = newId();
  await env.DB.prepare(
    `INSERT INTO user_files (id, user_id, kind, filename, mime, size_bytes, data, design_id, visibility, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'private', ?)`,
  )
    .bind(
      fileId,
      user.id,
      fileKind,
      filename,
      f.type || null,
      bytes.length,
      bytes,
      designId,
      JSON.stringify({ bounds, counts, units }),
    )
    .run();

  const learned = await tryLearnFromUpload(env, {
    userId: user.id,
    userName: user.displayName,
    designId,
    fileName: filename,
    geometry,
  });
  await logActivity(env, user.id, 'upload.design', {
    fileId,
    fileName: filename,
    designId,
    kind: fileKind,
    learned,
  });
  return json(
    {
      ok: true,
      file: { id: fileId, filename, kind: fileKind, sizeBytes: bytes.length, designId },
      design: { id: designId, bounds, units, visibility: 'private', category },
      learned,
    },
    201,
  );
}

// GET /api/uploads/mine lives in functions/api/uploads/mine.ts (Pages
// Functions routes files exactly — this file only serves POST /api/uploads).

