import type { Env } from '../../../src/lib/env';
import { json } from '../../../src/lib/env';
import { requireAdminUnlocked } from '../../../src/lib/auth';

// GET /api/admin/feed — Admin + PIN-unlocked only.
// Learning feed: latest 50 activity rows whose action is a learning or
// design event (learn.* / design.*), with the acting user's display name.
// { feed: [{ id, action, detail, userName, createdAt }] }
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const { results } = await context.env.DB.prepare(
    `SELECT a.id, a.action, a.detail_json AS detailJson, a.created_at AS createdAt,
            u.display_name AS userName
     FROM activity a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.action LIKE 'learn.%' OR a.action LIKE 'design.%'
     ORDER BY a.created_at DESC, a.id DESC LIMIT 50`,
  ).all();

  const feed = (results ?? []).map((r: Record<string, unknown>) => {
    let detail = null;
    try { detail = r.detailJson ? JSON.parse(String(r.detailJson)) : null; } catch { detail = String(r.detailJson); }
    return {
      id: r.id,
      action: r.action,
      detail,
      userName: r.userName ?? null,
      createdAt: r.createdAt,
    };
  });
  return json({ feed });
}
