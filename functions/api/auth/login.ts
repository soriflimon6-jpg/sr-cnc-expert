import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { verifyPassword } from '../../../src/lib/crypto';
import {
  clearSensitiveFailures,
  createSession,
  findUserByIdentifier,
  publicUser,
  readJsonBody,
  recordSensitiveFailure,
  sensitiveRateLimitResponse,
} from '../../../src/lib/auth';
import { logActivity } from '../../../src/lib/activity';

// POST /api/auth/login
// Body: { identifier, password, deviceLabel? }
// `identifier` is ONE field: username OR email. Forgiving rule: if it
// contains '@' but no '.' after the '@', '.com' is appended
// (so `soriflimon6@gmail` signs in as `soriflimon6@gmail.com`).
// Success creates a NEW per-device session and never invalidates other
// devices' sessions. Returns { token, user }.
// Wrong password / unknown identifier / no password set yet -> the SAME
// generic 401 (counts toward the rate limit: 5 failed attempts / 15 min
// / IP, D1-backed) — the response never reveals whether the account
// exists or has a password. The login page already links to first-time
// password setup for passwordless accounts.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const limited = await sensitiveRateLimitResponse(context.env, context.request, 'login');
  if (limited) return limited;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const identifier = String(body.identifier ?? '').trim();
  const password = String(body.password ?? '');
  const deviceLabel = String(body.deviceLabel ?? '').trim();
  if (!identifier || !password) {
    return error(
      'Username/email and password are required.',
      'ইউজারনেম/জিমেইল ও পাসওয়ার্ড দিতে হবে।',
      400,
    );
  }

  const fail = async (): Promise<Response> => {
    await recordSensitiveFailure(context.env, context.request, 'login');
    return error(
      'Wrong username/email or password.',
      'ভুল ইউজারনেম/জিমেইল বা পাসওয়ার্ড।',
      401,
    );
  };

  const user = await findUserByIdentifier(context.env, identifier);
  if (!user) return fail();
  // No password set yet (e.g. the pre-seeded Admin before first-time
  // setup): deliberately the SAME generic 401 as a wrong password —
  // the caller cannot tell the account exists but is passwordless.
  if (!user.password_hash) return fail();
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) return fail();

  await clearSensitiveFailures(context.env, context.request, 'login');
  const token = await createSession(context.env, user.id, deviceLabel || null);
  await logActivity(context.env, user.id, 'auth.login', { deviceLabel: deviceLabel || null });
  return json({ token, user: publicUser(user) });
}
