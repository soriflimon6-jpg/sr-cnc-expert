import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { hashPin, verifyPin } from '../../../src/lib/crypto';
import {
  clearSensitiveFailures,
  findUserByIdentifier,
  getSession,
  getSetting,
  isAdminIdentity,
  isValidPin,
  readJsonBody,
  recordSensitiveFailure,
  requireAdmin,
  sensitiveRateLimitResponse,
  setSetting,
} from '../../../src/lib/auth';

// POST /api/admin/pin-setup — sets / changes the Admin PIN (6 digits).
// The PIN hash is never returned. Wrong old PIN -> 401 (counts toward the
// rate limit: 5 failures / 15 min / IP, D1-backed).
//
// TWO PATHS:
//  A. A PIN already exists: an Admin session is required (as before) and
//     body { oldPin, newPin } — the old PIN must verify first.
//  B. NO PIN EXISTS YET (first time): either
//     (i)  a signed-in Admin sets it with body { newPin } (the original
//          flow), or
//     (ii) the FIRST-PIN BOOTSTRAP — no session — body { identifier, newPin }
//          where `identifier` must name the PRE-SEEDED Admin account
//          (migrations/0004: soriflimon6@gmail.com / srlimonsharif): the
//          account must exist, be is_admin=1, still be passwordless, and
//          be on the Admin allowlist. This closes the bootstrap circularity
//          (first-password needs a PIN, PIN setup needed an Admin session,
//          and a passwordless Admin could never sign in).
//     RESIDUAL RISK (honest, see migrations/0004): the bootstrap is
//     first-come-wins by design — anyone who reaches the URL before the
//     owner could set the first PIN. The URL is unlisted until the owner
//     has set the PIN + password, and the owner must do both IMMEDIATELY
//     on receiving the link, before sharing it. Once a PIN exists this
//     path is gone forever: pin-setup requires an Admin session.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const limited = await sensitiveRateLimitResponse(context.env, context.request, 'pin-setup');
  if (limited) return limited;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const newPin = body.newPin;
  if (!isValidPin(newPin)) {
    return error('New PIN must be 6 digits.', 'নতুন পিন ৬ সংখ্যার হতে হবে।', 400);
  }

  const existingHash = await getSetting(context.env, 'admin_pin_hash');
  if (!existingHash) {
    // Path B: no PIN exists yet.
    const sessionUser = await getSession(context.env, context.request);
    if (sessionUser) {
      // (i) Signed-in user setting the first PIN: must be an Admin.
      if (!sessionUser.isAdmin) {
        return error('Admin only.', 'শুধুমাত্র অ্যাডমিন এই কাজটি করতে পারবেন।', 403);
      }
    } else {
      // (ii) Unauthenticated first-PIN bootstrap: the request must name
      // the pre-seeded passwordless Admin account, nothing else.
      const identifier = String(body.identifier ?? '').trim();
      if (!identifier) {
        await recordSensitiveFailure(context.env, context.request, 'pin-setup');
        return error(
          'Admin sign-in is required to set the first PIN.',
          'প্রথম পিন সেট করতে অ্যাডমিন পরিচয় দিতে হবে।',
          401,
        );
      }
      const user = await findUserByIdentifier(context.env, identifier);
      const allowlisted =
        user !== null && (await isAdminIdentity(context.env, user.email, user.username));
      if (!user || !user.is_admin || user.password_hash || !allowlisted) {
        await recordSensitiveFailure(context.env, context.request, 'pin-setup');
        return error(
          'Admin sign-in is required to set the first PIN.',
          'প্রথম পিন সেট করতে অ্যাডমিন পরিচয় দিতে হবে।',
          401,
        );
      }
    }
    await setSetting(context.env, 'admin_pin_hash', await hashPin(newPin));
    await clearSensitiveFailures(context.env, context.request, 'pin-setup');
    return json({ ok: true, message: 'Admin PIN set.', message_bn: 'অ্যাডমিন পিন সেট হয়েছে।' });
  }

  // Path A: a PIN already exists — Admin session required, old PIN must verify.
  const checked = await requireAdmin(context.env, context.request);
  if ('response' in checked) return checked.response;

  const oldPin = body.oldPin;
  if (!isValidPin(oldPin)) {
    return error('Old PIN is required to change the PIN.', 'পিন বদলাতে পুরোনো পিন দিতে হবে।', 400);
  }
  const oldOk = await verifyPin(oldPin, existingHash);
  if (!oldOk) {
    await recordSensitiveFailure(context.env, context.request, 'pin-setup');
    return error('Wrong old PIN.', 'ভুল পুরোনো পিন।', 401);
  }
  await setSetting(context.env, 'admin_pin_hash', await hashPin(newPin));
  await clearSensitiveFailures(context.env, context.request, 'pin-setup');
  return json({ ok: true, message: 'Admin PIN changed.', message_bn: 'পিন বদলে গেছে।' });
}
