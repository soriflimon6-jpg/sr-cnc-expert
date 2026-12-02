import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { newToken, verifyPin } from '../../../src/lib/crypto';
import {
  clearSensitiveFailures,
  getSetting,
  isValidPin,
  readJsonBody,
  recordSensitiveFailure,
  requireAdmin,
  sensitiveRateLimitResponse,
} from '../../../src/lib/auth';

// POST /api/admin/pin-unlock — Admin only.
// Body: { pin } (6 digits). Verifies the Admin PIN (rate limited: 5 failed
// attempts / 15 min / IP) and, on success, creates a 30-minute unlock token
// in admin_unlocks. Returns { unlockToken, expiresAt }.
// Admin panel endpoints (settings, users) require this token in the
// x-admin-unlock header IN ADDITION to the Admin session — knowing the PIN
// alone never grants access, and an Admin session alone is not enough for
// the panel. Wrong PIN -> 401.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdmin(context.env, context.request);
  if ('response' in checked) return checked.response;

  const limited = await sensitiveRateLimitResponse(context.env, context.request, 'pin-unlock');
  if (limited) return limited;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const pin = body.pin;
  if (!isValidPin(pin)) {
    return error('PIN must be 6 digits.', 'পিন ৬ সংখ্যার হতে হবে।', 400);
  }

  const pinHash = await getSetting(context.env, 'admin_pin_hash');
  if (!pinHash) {
    return error(
      'Admin PIN is not set yet.',
      'অ্যাডমিন পিন এখনো সেট করা হয়নি — প্রথমে পিন সেট করুন।',
      400,
    );
  }
  const ok = await verifyPin(pin, pinHash);
  if (!ok) {
    await recordSensitiveFailure(context.env, context.request, 'pin-unlock');
    return error('Wrong PIN.', 'ভুল পিন।', 401);
  }

  await clearSensitiveFailures(context.env, context.request, 'pin-unlock');
  const token = newToken();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  // Drop this admin's expired unlocks, then issue the new one.
  await context.env.DB.prepare(
    `DELETE FROM admin_unlocks WHERE user_id = ? AND expires_at <= ?`,
  )
    .bind(checked.user.id, new Date().toISOString())
    .run();
  await context.env.DB.prepare(
    'INSERT INTO admin_unlocks (token, user_id, expires_at) VALUES (?, ?, ?)',
  )
    .bind(token, checked.user.id, expiresAt)
    .run();
  return json({ unlockToken: token, expiresAt });
}
