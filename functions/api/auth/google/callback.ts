import type { Env } from '../../../../src/lib/env';
import { error } from '../../../../src/lib/env';
import { newId } from '../../../../src/lib/crypto';
import {
  EMAIL_RE,
  USERNAME_RE,
  createSession,
  isAdminIdentity,
} from '../../../../src/lib/auth';
import { logActivity } from '../../../../src/lib/activity';
import {
  GOOGLE_NOT_SETUP,
  GOOGLE_STATE_COOKIE,
  GOOGLE_TOKEN_COOKIE,
  GOOGLE_TOKEN_URL,
  GOOGLE_USERINFO_URL,
  googleRedirectUri,
  readCookie,
  secureFlag,
} from '../../../../src/lib/google-oauth';

// GET /api/auth/google/callback — Google OAuth callback.
// Validates the `state` against the httpOnly cookie set by /api/auth/google
// (missing/invalid state -> 400/403 and NO user is created), exchanges the
// code for tokens, fetches the Google profile (requires a verified email),
// then find-or-creates the user by Gmail and creates a per-device session
// with the existing session helper. The session token is handed to the
// browser in a short-lived cookie (sr-cnc-google-token, 120 s) that the
// client moves into localStorage and deletes (see public/js/auth.js
// claimGoogleToken); it is never put in the URL. The browser is then
// redirected to `/`.
// Google-created accounts have NO password set (password_hash NULL) — they
// sign in via Google, or set a password later via first-time password
// setup. Admin is recognised server-side via the existing allowlist, so
// the owner's Gmail becomes Admin exactly as with a normal registration.

function clearStateCookie(request: Request): string {
  return `${GOOGLE_STATE_COOKIE}=; HttpOnly; Path=/api/auth/google; Max-Age=0; SameSite=Lax${secureFlag(request)}`;
}

/**
 * Derive a valid, unused username from the Gmail local part
 * (e.g. soriflimon6@gmail.com -> soriflimon6). Sanitised to USERNAME_RE
 * (3–30 chars); suffixed with -2, -3… when taken.
 */
async function uniqueUsername(env: Env, localPart: string): Promise<string> {
  let base = localPart
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30);
  if (base.length < 3) base = `${base}user`.slice(0, 30);
  if (!USERNAME_RE.test(base)) base = 'user';
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate =
      attempt === 0 ? base : `${base.slice(0, 27)}-${attempt + 1}`.slice(0, 30);
    if (!USERNAME_RE.test(candidate)) continue;
    const taken = await env.DB.prepare('SELECT id FROM users WHERE lower(username) = ?')
      .bind(candidate)
      .first();
    if (!taken) return candidate;
  }
  return `user-${newId().slice(0, 8)}`;
}

export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const { env, request } = context;
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const denied = url.searchParams.get('error');

  if (denied) {
    return error(
      `Google sign-in was cancelled (${denied}).`,
      'Google সাইন-ইন বাতিল করা হয়েছে।',
      400,
    );
  }
  if (!code || !state) {
    return error(
      'Missing sign-in code or state from Google.',
      'Google থেকে সাইন-ইন কোড বা state আসেনি।',
      400,
    );
  }
  const savedState = readCookie(request, GOOGLE_STATE_COOKIE);
  if (!savedState || savedState !== state) {
    return error(
      'Invalid sign-in request (state does not match) — please try signing in again.',
      'অবৈধ সাইন-ইন অনুরোধ (state মেলেনি) — আবার চেষ্টা করুন।',
      403,
    );
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return error(GOOGLE_NOT_SETUP.en, GOOGLE_NOT_SETUP.bn, 501);
  }

  // Exchange the code for tokens.
  let tokenJson: { access_token?: string };
  try {
    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: googleRedirectUri(request),
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      return error(
        'Google did not accept the sign-in code — please try again.',
        'Google সাইন-ইন কোডটি গ্রহণ করেনি — আবার চেষ্টা করুন।',
        400,
      );
    }
    tokenJson = (await tokenRes.json()) as { access_token?: string };
  } catch {
    return error(
      'Could not reach Google — please try again.',
      'Google-এর সঙ্গে যোগাযোগ করা যায়নি — আবার চেষ্টা করুন।',
      502,
    );
  }
  if (!tokenJson.access_token) {
    return error(
      'Google did not return a sign-in token — please try again.',
      'Google সাইন-ইন টোকেন দেয়নি — আবার চেষ্টা করুন।',
      400,
    );
  }

  // Fetch the Google profile; a verified email is required.
  let profile: { email?: string; email_verified?: boolean; name?: string };
  try {
    const uiRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!uiRes.ok) {
      return error(
        'Could not read your Google profile — please try again.',
        'আপনার Google প্রোফাইল পড়া যায়নি — আবার চেষ্টা করুন।',
        400,
      );
    }
    profile = (await uiRes.json()) as { email?: string; email_verified?: boolean; name?: string };
  } catch {
    return error(
      'Could not reach Google — please try again.',
      'Google-এর সঙ্গে যোগাযোগ করা যায়নি — আবার চেষ্টা করুন।',
      502,
    );
  }
  const email = (profile.email ?? '').trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email) || profile.email_verified !== true) {
    return error(
      'Google did not return a verified email address.',
      'Google থেকে যাচাইকৃত জিমেইল পাওয়া যায়নি।',
      400,
    );
  }

  // Find-or-create the user by Gmail (no password on Google accounts).
  const existing = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?')
    .bind(email)
    .first<{ id: string }>();
  let userId: string;
  if (existing) {
    userId = existing.id;
  } else {
    const username = await uniqueUsername(env, email.split('@')[0]);
    const displayName = (profile.name ?? '').trim().slice(0, 100) || email.split('@')[0];
    const isAdmin = await isAdminIdentity(env, email, username);
    userId = newId();
    await env.DB.prepare(
      `INSERT INTO users (id, email, username, display_name, phone, password_hash, is_admin)
       VALUES (?, ?, ?, ?, NULL, NULL, ?)`,
    )
      .bind(userId, email, username, displayName, isAdmin ? 1 : 0)
      .run();
  }

  const token = await createSession(env, userId, 'Google sign-in');
  await logActivity(env, userId, 'auth.google_login', { email });

  const headers = new Headers({ location: '/' });
  headers.append('set-cookie', clearStateCookie(request));
  headers.append(
    'set-cookie',
    `${GOOGLE_TOKEN_COOKIE}=${token}; Path=/; Max-Age=120; SameSite=Lax${secureFlag(request)}`,
  );
  return new Response(null, { status: 302, headers });
}
