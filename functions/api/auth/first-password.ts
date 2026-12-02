import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { hashPassword, verifyPin } from '../../../src/lib/crypto';
import {
  clearSensitiveFailures,
  findUserByIdentifier,
  getSetting,
  isValidPin,
  readJsonBody,
  recordSensitiveFailure,
  sensitiveRateLimitResponse,
  validatePassword,
} from '../../../src/lib/auth';

// POST /api/auth/first-password
// Body: { identifier, pin, newPassword }
// For an account that exists with password_hash NULL: verifies the Admin PIN
// (settings admin_pin_hash) and sets the password. Nothing is written when
// any check fails:
//   - unknown identifier        -> 404 'এই জিমেইল/ইউজারনেমে কোনো অ্যাকাউন্ট পাওয়া যায়নি।'
//   - account already has one   -> 400 'এই অ্যাকাউন্টে ইতিমধ্যে পাসওয়ার্ড সেট করা আছে — সাইন ইন করুন।'
//   - no PIN set yet            -> 400 'অ্যাডমিন পিন এখনো সেট করা হয়নি।'
//                                 (counts toward the rate limit, like every
//                                 other failure path — audit fix #9)
//   - wrong PIN                 -> 401 'ভুল অ্যাডমিন পিন।' (counts toward the rate limit)
//   - weak new password         -> 400 (min 8 chars, not common, not equal
//                                 to the username/email local part)
// Success -> { ok: true }; the user then signs in normally.
// The pre-seeded Admin account (migrations/0004) is activated this way:
// the owner sets the first PIN via the pin-setup bootstrap, then sets the
// first password here with that PIN.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const limited = await sensitiveRateLimitResponse(context.env, context.request, 'first-password');
  if (limited) return limited;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const identifier = String(body.identifier ?? '').trim();
  const pin = body.pin;
  const newPassword = String(body.newPassword ?? '');
  if (!identifier || pin === undefined || !newPassword) {
    return error(
      'Identifier, Admin PIN and a new password are required.',
      'জিমেইল/ইউজারনেম, অ্যাডমিন পিন ও নতুন পাসওয়ার্ড দিতে হবে।',
      400,
    );
  }
  if (!isValidPin(pin)) {
    return error('PIN must be 6 digits.', 'পিন ৬ সংখ্যার হতে হবে।', 400);
  }

  const user = await findUserByIdentifier(context.env, identifier);
  if (!user) {
    await recordSensitiveFailure(context.env, context.request, 'first-password');
    return error(
      'No account found for this email/username.',
      'এই জিমেইল/ইউজারনেমে কোনো অ্যাকাউন্ট পাওয়া যায়নি।',
      404,
    );
  }
  if (user.password_hash) {
    await recordSensitiveFailure(context.env, context.request, 'first-password');
    return error(
      'A password is already set on this account. Please sign in.',
      'এই অ্যাকাউন্টে ইতিমধ্যে পাসওয়ার্ড সেট করা আছে — সাইন ইন করুন।',
      400,
    );
  }
  const pwCheck = validatePassword(newPassword, user.username, user.email);
  if (!pwCheck.ok) {
    return error(pwCheck.error ?? 'Weak password.', pwCheck.errorBn ?? 'পাসওয়ার্ড দুর্বল।', 400);
  }
  const pinHash = await getSetting(context.env, 'admin_pin_hash');
  if (!pinHash) {
    // No PIN set yet — recorded as a failure like the wrong-PIN path, so
    // this branch cannot be probed without limit.
    await recordSensitiveFailure(context.env, context.request, 'first-password');
    return error(
      'Admin PIN is not set yet.',
      'অ্যাডমিন পিন এখনো সেট করা হয়নি — অ্যাডমিনকে প্রথমে পিন সেট করতে হবে।',
      400,
    );
  }
  const pinOk = await verifyPin(pin, pinHash);
  if (!pinOk) {
    await recordSensitiveFailure(context.env, context.request, 'first-password');
    return error('Wrong Admin PIN.', 'ভুল অ্যাডমিন পিন।', 401);
  }

  await clearSensitiveFailures(context.env, context.request, 'first-password');
  const passwordHash = await hashPassword(newPassword);
  const result = await context.env.DB.prepare(
    `UPDATE users SET password_hash = ?, updated_at = datetime('now')
     WHERE id = ? AND password_hash IS NULL`,
  )
    .bind(passwordHash, user.id)
    .run();
  if ((result.meta?.changes ?? 0) === 0) {
    // Lost a race with another setup, or the account changed meanwhile.
    return error(
      'A password is already set on this account. Please sign in.',
      'এই অ্যাকাউন্টে ইতিমধ্যে পাসওয়ার্ড সেট করা আছে — সাইন ইন করুন।',
      400,
    );
  }
  return json({ ok: true, message: 'Password set. Please sign in.', message_bn: 'পাসওয়ার্ড সেট হয়েছে — এখন সাইন ইন করুন।' });
}
