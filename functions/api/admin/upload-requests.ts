import type { Env } from '../../../src/lib/env';
import { json } from '../../../src/lib/env';
import { requireAdminUnlocked } from '../../../src/lib/auth';

// GET /api/admin/upload-requests — Admin + PIN-unlocked only.
// ?status=pending|approved|rejected filters. Includes requester names.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const url = new URL(context.request.url);
  const status = url.searchParams.get('status');
  const valid = ['pending', 'approved', 'rejected'].includes(status ?? '');
  const { results } = valid
    ? await context.env.DB.prepare(
        `SELECT ur.id, ur.user_id, ur.reason, ur.status, ur.decided_by, ur.created_at, ur.decided_at,
                u.display_name, u.email, u.username
         FROM upload_requests ur LEFT JOIN users u ON u.id = ur.user_id
         WHERE ur.status = ? ORDER BY ur.created_at DESC, ur.id DESC`,
      )
        .bind(status)
        .all()
    : await context.env.DB.prepare(
        `SELECT ur.id, ur.user_id, ur.reason, ur.status, ur.decided_by, ur.created_at, ur.decided_at,
                u.display_name, u.email, u.username
         FROM upload_requests ur LEFT JOIN users u ON u.id = ur.user_id
         ORDER BY ur.created_at DESC, ur.id DESC`,
      ).all();

  const requests = (results ?? []).map((r: Record<string, unknown>) => ({
    id: r.id,
    userId: r.user_id,
    userName: r.display_name,
    userEmail: r.email,
    username: r.username,
    reason: r.reason,
    status: r.status,
    decidedBy: r.decided_by,
    createdAt: r.created_at,
    decidedAt: r.decided_at,
  }));
  return json({ count: requests.length, requests });
}
