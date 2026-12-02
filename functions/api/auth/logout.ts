import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { bearerToken } from '../../../src/lib/auth';

// POST /api/auth/logout — deletes ONLY this device's session row.
// Other devices stay signed in. Returns { ok: true }.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const token = bearerToken(context.request);
  if (!token) {
    return error('Sign in required.', 'সাইন ইন করা নেই — অনুগ্রহ করে সাইন ইন করুন।', 401);
  }
  await context.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(token).run();
  return json({ ok: true });
}
