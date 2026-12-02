import type { Env } from '../../../../../src/lib/env';
import { error, json } from '../../../../../src/lib/env';
import { readJsonBody, requireAdminUnlocked } from '../../../../../src/lib/auth';
import { logActivity } from '../../../../../src/lib/activity';

// POST /api/admin/upload-requests/:id/decide — Admin + PIN-unlocked only.
// Body: { status: 'approved' | 'rejected' }. Only a pending request can be
// decided. Logs the decision in the activity feed.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;
  const id = String(context.params.id ?? '');
  if (!id) return error('Not found.', 'পাওয়া যায়নি।', 404);

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const status = String(body.status ?? '');
  if (status !== 'approved' && status !== 'rejected') {
    return error("status must be approved or rejected.", 'স্ট্যাটাস approved বা rejected হতে হবে।', 400);
  }

  const row = await context.env.DB.prepare(
    'SELECT id, user_id, status FROM upload_requests WHERE id = ?',
  )
    .bind(id)
    .first<{ id: string; user_id: string; status: string }>();
  if (!row) {
    return error('Request not found.', 'অনুরোধটি পাওয়া যায়নি।', 404);
  }
  if (row.status !== 'pending') {
    return error('This request was already decided.', 'এই অনুরোধের সিদ্ধান্ত ইতিমধ্যে নেওয়া হয়েছে।', 409);
  }

  await context.env.DB.prepare(
    `UPDATE upload_requests SET status = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?`,
  )
    .bind(status, checked.user.id, id)
    .run();
  await logActivity(context.env, checked.user.id, 'upload_request.decided', {
    requestId: id,
    forUserId: row.user_id,
    status,
  });
  return json({ ok: true, request: { id, status } });
}
