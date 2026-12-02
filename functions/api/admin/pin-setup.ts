import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { hashPin, verifyPin } from '../../../src/lib/crypto';
import {
  clearSensitiveFailures,
  getSetting,
  isValidPin,
  readJsonBody,
  recordSensitiveFailure,
  requireAdmin,
  sensitiveRateLimitResponse,
  setSetting,
} from '../../../src/lib/auth';

// POST /api/admin/pin-setup — Admin only.
// First time (no PIN set yet): body { newPin } (6 digits) sets the Admin PIN.
// When a PIN already exists: body { oldPin, newPin } — the old PIN must
// verify before the PIN is changed. The PIN hash is never returned.
// Wrong old PIN -> 401 (counts toward the rate limit: 5 failures / 15 min / IP).
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdmin(context.env, context.request);
  if ('response' in checked) return checked.response;

  const limited = sensitiveRateLimitResponse(context.request, 'pin-setup');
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
    await setSetting(context.env, 'admin_pin_hash', await hashPin(newPin));
    clearSensitiveFailures(context.request, 'pin-setup');
    return json({ ok: true, message: 'Admin PIN set.', message_bn: 'অ্যাডমিন পিন সেট হয়েছে।' });
  }

  // A PIN already exists: changing it requires the old PIN.
  const oldPin = body.oldPin;
  if (!isValidPin(oldPin)) {
    return error('Old PIN is required to change the PIN.', 'পিন বদলাতে পুরোনো পিন দিতে হবে।', 400);
  }
  const oldOk = await verifyPin(oldPin, existingHash);
  if (!oldOk) {
    recordSensitiveFailure(context.request, 'pin-setup');
    return error('Wrong old PIN.', 'ভুল পুরোনো পিন।', 401);
  }
  await setSetting(context.env, 'admin_pin_hash', await hashPin(newPin));
  clearSensitiveFailures(context.request, 'pin-setup');
  return json({ ok: true, message: 'Admin PIN changed.', message_bn: 'অ্যাডমিন পিন বদলে গেছে।' });
}
