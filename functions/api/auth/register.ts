import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { hashPassword, newId } from '../../../src/lib/crypto';
import {
  EMAIL_RE,
  USERNAME_RE,
  createSession,
  isAdminIdentity,
  normalizeIdentifier,
  publicUser,
  readJsonBody,
} from '../../../src/lib/auth';

// POST /api/auth/register
// Body: { displayName, username, password (>= 6 chars), email?, phone?, deviceLabel? }
// Creates the user (is_admin=1 iff the email/username matches the Admin
// allowlist in settings), creates a per-device session, returns
// { token, user: { id, displayName, username, email, phone, isAdmin, createdAt } }.
// Does NOT auto-login anywhere else — the token is returned so the client can
// store it, and the login page sends the user to Sign In with a confirmation.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }

  const displayName = String(body.displayName ?? '').trim();
  const usernameRaw = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  const emailRaw = String(body.email ?? '').trim();
  const phone = String(body.phone ?? '').trim();
  const deviceLabel = String(body.deviceLabel ?? '').trim();

  if (!displayName || displayName.length > 100) {
    return error('Display name is required.', 'নাম দিতে হবে।', 400);
  }
  if (!usernameRaw) {
    return error('Username is required.', 'ইউজারনেম দিতে হবে।', 400);
  }
  if (usernameRaw.includes('@')) {
    return error(
      'Username cannot contain @.',
      'ইউজারনেমে @ ব্যবহার করা যায় না — জিমেইল নিচের জিমেইলের ঘরে দিন।',
      400,
    );
  }
  if (!USERNAME_RE.test(usernameRaw)) {
    return error(
      'Username must be 3-30 characters (letters, numbers, _ . -).',
      'ইউজারনেম ৩–৩০ অক্ষরের হতে হবে (অক্ষর, সংখ্যা, _ . -)।',
      400,
    );
  }
  if (password.length < 6) {
    return error(
      'Password must be at least 6 characters.',
      'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
      400,
    );
  }
  // Forgiving rule (same as login): `name@gmail` without `.com` is completed.
  const email = emailRaw ? normalizeIdentifier(emailRaw) : null;
  if (email && !EMAIL_RE.test(email)) {
    return error('Invalid email address.', 'জিমেইল ঠিকানাটি ঠিক নয়।', 400);
  }
  if (phone && phone.length > 30) {
    return error('Phone number is too long.', 'ফোন নম্বরটি অনেক লম্বা।', 400);
  }

  const username = usernameRaw.toLowerCase();
  const { env } = context;

  const existingUsername = await env.DB.prepare('SELECT id FROM users WHERE lower(username) = ?')
    .bind(username)
    .first();
  if (existingUsername) {
    return error(
      'Username is already taken.',
      'এই ইউজারনেমটি ইতিমধ্যে নেওয়া হয়েছে — অন্য একটি বেছে নিন।',
      409,
    );
  }
  if (email) {
    const existingEmail = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?')
      .bind(email)
      .first();
    if (existingEmail) {
      return error(
        'An account already exists for this email. Please sign in.',
        'এই জিমেইলে অ্যাকাউন্ট আছে — সাইন ইন করুন',
        409,
      );
    }
  }

  const isAdmin = await isAdminIdentity(env, email, username);
  const id = newId();
  const passwordHash = await hashPassword(password);
  await env.DB.prepare(
    `INSERT INTO users (id, email, username, display_name, phone, password_hash, is_admin)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, email, username, displayName, phone || null, passwordHash, isAdmin ? 1 : 0)
    .run();

  const token = await createSession(env, id, deviceLabel || null);
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  return json({ token, user: publicUser(row as never) }, 201);
}
