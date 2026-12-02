import type { Env } from '../../../src/lib/env';
import { json } from '../../../src/lib/env';
import { requireAdminUnlocked } from '../../../src/lib/auth';

// GET /api/admin/teaching — Admin + PIN-unlocked only.
// Lists the teaching materials (Admin-only 'সফটওয়্যারকে শেখানো' library)
// with their status, newest first.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const { results } = await context.env.DB.prepare(
    `SELECT tm.id, tm.title, tm.url, tm.skill, tm.status, tm.created_at AS createdAt,
            u.display_name AS createdByName
     FROM teaching_materials tm LEFT JOIN users u ON u.id = tm.created_by
     ORDER BY tm.created_at DESC, tm.id ASC`,
  ).all();

  const materials = (results ?? []).map((r: Record<string, unknown>) => ({
    id: r.id,
    title: r.title,
    url: r.url,
    skill: r.skill,
    status: r.status,
    createdByName: r.createdByName ?? null,
    createdAt: r.createdAt,
  }));
  return json({ count: materials.length, materials });
}
