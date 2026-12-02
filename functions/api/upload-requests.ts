import type { Env } from '../../src/lib/env';
import { error, json } from '../../src/lib/env';
import { newId, readJsonBody, requireUser } from '../../src/lib/auth';
import { logActivity } from '../../src/lib/activity';

// POST /api/upload-requests — signed-in users ask the Admin for upload
// permission. Body: { reason }. One pending request per user at most.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;
  const { env } = context;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const reason = String(body.reason ?? '').trim();
  if (!reason || reason.length > 1000) {
    return error('Please write a reason.', 'অনুরোধের কারণ লিখুন।', 400);
  }

  const existing = await env.DB.prepare(
    `SELECT id FROM upload_requests WHERE user_id = ? AND status = 'pending' LIMIT 1`,
  )
    .bind(checked.user.id)
    .first();
  if (existing) {
    return error(
      'You already have a pending upload request.',
      'আপনার একটি আপলোডের অনুরোধ ইতিমধ্যে অপেক্ষায় আছে।',
      400,
    );
  }

  const id = newId();
  await env.DB.prepare(
    `INSERT INTO upload_requests (id, user_id, reason, status) VALUES (?, ?, ?, 'pending')`,
  )
    .bind(id, checked.user.id, reason)
    .run();
  await logActivity(env, checked.user.id, 'upload_request.created', { requestId: id });
  return json({ ok: true, request: { id, reason, status: 'pending' } }, 201);
}
