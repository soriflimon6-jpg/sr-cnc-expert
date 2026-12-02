import type { Env } from '../../../src/lib/env';
import { json } from '../../../src/lib/env';
import { requireAdminUnlocked } from '../../../src/lib/auth';

// GET /api/admin/activity — Admin + PIN-unlocked only.
// Latest 100 activity rows with the acting user's display name.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const { results } = await context.env.DB.prepare(
    `SELECT a.id, a.user_id, a.action, a.detail_json, a.created_at, u.display_name
     FROM activity a LEFT JOIN users u ON u.id = a.user_id
     ORDER BY a.created_at DESC, a.id DESC LIMIT 100`,
  ).all();
  const activity = (results ?? []).map((r: Record<string, unknown>) => ({
    id: r.id,
    userId: r.user_id,
    userName: r.display_name,
    action: r.action,
    detail: r.detail_json ? JSON.parse(String(r.detail_json)) : null,
    createdAt: r.created_at,
  }));
  return json({ count: activity.length, activity });
}
