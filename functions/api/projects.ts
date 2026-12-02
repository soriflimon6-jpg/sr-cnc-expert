import type { Env } from '../../src/lib/env';
import { error, json } from '../../src/lib/env';
import { newId, readJsonBody, requireUser } from '../../src/lib/auth';
import { logActivity } from '../../src/lib/activity';

// /api/projects — the signed-in user's own projects + own uploaded files.
// GET  -> { projects: [...], files: [...] } (own only)
// POST -> { name, designId?, dimensionsJson? } creates a project.
//   dimensionsJson: { length, width, thickness, unit: 'mm'|'inch'|'unknown' }
//   designId, when given, must be a public design, or one of the user's own
//   (private) designs, or any design when the caller is Admin.
// DELETE lives in functions/api/projects/[id].ts.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;
  const { env } = context;
  const user = checked.user;

  const { results: projectRows } = await env.DB.prepare(
    `SELECT p.id, p.name, p.design_id, p.dimensions_json, p.status, p.created_at,
            d.name_bn, d.name_en, d.category
     FROM projects p LEFT JOIN designs d ON d.id = p.design_id
     WHERE p.user_id = ? ORDER BY p.created_at DESC, p.id DESC`,
  )
    .bind(user.id)
    .all();
  const projects = (projectRows ?? []).map((r: Record<string, unknown>) => ({
    id: r.id,
    name: r.name,
    designId: r.design_id,
    designNameBn: r.name_bn,
    designNameEn: r.name_en,
    category: r.category,
    dimensions: r.dimensions_json ? JSON.parse(String(r.dimensions_json)) : null,
    status: r.status,
    createdAt: r.created_at,
  }));

  const { results: fileRows } = await env.DB.prepare(
    `SELECT uf.id, uf.kind, uf.filename, uf.mime, uf.size_bytes, uf.design_id,
            uf.visibility, uf.metadata_json, uf.created_at, d.name_bn, d.name_en
     FROM user_files uf LEFT JOIN designs d ON d.id = uf.design_id
     WHERE uf.user_id = ? ORDER BY uf.created_at DESC, uf.id DESC`,
  )
    .bind(user.id)
    .all();
  const files = (fileRows ?? []).map((r: Record<string, unknown>) => ({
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

  return json({ projects, files });
}

export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;
  const { env } = context;
  const user = checked.user;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const name = String(body.name ?? '').trim();
  if (!name || name.length > 200) {
    return error('Project name is required.', 'প্রজেক্টের নাম দিতে হবে।', 400);
  }
  const designId = body.designId === undefined || body.designId === null ? null : String(body.designId);
  let dimensions: { length?: number; width?: number; thickness?: number; unit?: string } | null = null;
  if (body.dimensionsJson !== undefined && body.dimensionsJson !== null) {
    const d = body.dimensionsJson as Record<string, unknown>;
    if (!d || typeof d !== 'object' || Array.isArray(d)) {
      return error('dimensionsJson must be an object.', 'মাপের তথ্য ঠিক নয়।', 400);
    }
    const num = (v: unknown): number | undefined => {
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    const unit = String(d.unit ?? 'unknown');
    if (!['mm', 'inch', 'unknown'].includes(unit)) {
      return error('unit must be mm, inch or unknown.', 'একক mm, inch বা unknown হতে হবে।', 400);
    }
    dimensions = {
      length: num(d.length),
      width: num(d.width),
      thickness: num(d.thickness),
      unit,
    };
    if (dimensions.length === undefined && dimensions.width === undefined && dimensions.thickness === undefined) {
      return error('Give at least one dimension.', 'অন্তত একটি মাপ দিন।', 400);
    }
  }

  if (designId) {
    const design = await env.DB.prepare('SELECT id, visibility FROM designs WHERE id = ?')
      .bind(designId)
      .first<{ id: string; visibility: string }>();
    if (!design) {
      return error('Design not found.', 'ডিজাইনটি পাওয়া যায়নি।', 404);
    }
    const own =
      user.isAdmin ||
      design.visibility === 'public' ||
      (await env.DB.prepare('SELECT 1 FROM user_files WHERE design_id = ? AND user_id = ?')
        .bind(designId, user.id)
        .first());
    if (!own) {
      return error('That design is not yours.', 'ডিজাইনটি আপনার নয়।', 403);
    }
  }

  const id = newId();
  await env.DB.prepare(
    `INSERT INTO projects (id, user_id, design_id, name, dimensions_json, status)
     VALUES (?, ?, ?, ?, ?, 'draft')`,
  )
    .bind(id, user.id, designId, name, dimensions ? JSON.stringify(dimensions) : null)
    .run();
  await logActivity(env, user.id, 'project.created', { projectId: id, name, designId });
  return json(
    { ok: true, project: { id, name, designId, dimensions, status: 'draft' } },
    201,
  );
}
