import type { Env } from '../../../../src/lib/env';
import { error } from '../../../../src/lib/env';
import { requireUser } from '../../../../src/lib/auth';
import { derivedContentType } from '../../../../src/lib/file-parse';
import { logActivity } from '../../../../src/lib/activity';

// GET /api/uploads/:id/download — owner or Admin only.
// Anyone else (including guests and other users) gets 404, never a hint
// that the file exists. Private files never leak.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;
  const id = String(context.params.id ?? '');
  if (!id) return error('Not found.', 'পাওয়া যায়নি।', 404);

  const row = await context.env.DB.prepare(
    'SELECT id, user_id, filename, mime, size_bytes, data FROM user_files WHERE id = ?',
  )
    .bind(id)
    .first<{ id: string; user_id: string; filename: string; mime: string | null; size_bytes: number; data: ArrayBuffer }>();
  if (!row || (row.user_id !== checked.user.id && !checked.user.isAdmin)) {
    return error('Not found.', 'পাওয়া যায়নি।', 404);
  }
  if (!row.data) {
    return error('File data is missing.', 'ফাইলের তথ্য পাওয়া যায়নি।', 404);
  }
  const safeName = String(row.filename).replace(/["\r\n]/g, '_');
  await logActivity(context.env, checked.user.id, 'upload.download', { fileId: row.id, fileName: row.filename });
  // Copy the D1 BLOB into a fresh Uint8Array: D1 may hand back a view over
  // a shared/pooled buffer, and serving that view directly can produce an
  // empty body in some runtimes. The copy is the exact stored bytes.
  const bytes = new Uint8Array(row.data as ArrayBuffer).slice();
  return new Response(bytes, {
    status: 200,
    headers: {
      // Content-type is derived from the sniffed bytes / extension — never
      // the client-supplied stored mime (see derivedContentType).
      'content-type': derivedContentType(row.filename, bytes),
      'content-disposition': `attachment; filename="${safeName}"`,
      'content-length': String(bytes.byteLength),
      'cache-control': 'no-store',
    },
  });
}
