import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { requireUser } from '../../../src/lib/auth';

// GET /api/uploads/mine — the caller's own files (metadata only, never the
// BLOB). Kept as its own file (not in uploads/index.ts) because Pages
// Functions routes files exactly: uploads/index.ts only serves /api/uploads,
// it does NOT catch /api/uploads/mine.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;

  const { results } = await context.env.DB.prepare(
    `SELECT uf.id, uf.kind, uf.filename, uf.mime, uf.size_bytes, uf.design_id,
            uf.visibility, uf.metadata_json, uf.created_at,
            d.name_bn, d.name_en
     FROM user_files uf LEFT JOIN designs d ON d.id = uf.design_id
     WHERE uf.user_id = ? ORDER BY uf.created_at DESC, uf.id DESC`,
  )
    .bind(checked.user.id)
    .all();
  const files = (results ?? []).map((r: Record<string, unknown>) => ({
    id: r.id,
    kind: r.kind,
    filename: r.filename,
    mime: r.mime,
    sizeBytes: r.size_bytes,
    designId: r.design_id,
    designNameBn: r.name_bn,
    designNameEn: r.name_en,
    visibility: r.visibility,
    metadata: r.metadata_json ? JSON.parse(String(r.metadata_json)) : null,
    createdAt: r.created_at,
    downloadUrl: `/api/uploads/${r.id}/download`,
  }));
  return json({ count: files.length, files });
}
