import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { getSession } from '../../../src/lib/auth';

// GET /api/auth/me — current user for a Bearer token, or 401.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const user = await getSession(context.env, context.request);
  if (!user) {
    return error('Sign in required.', 'সাইন ইন করা নেই — অনুগ্রহ করে সাইন ইন করুন।', 401);
  }
  return json({ user });
}
