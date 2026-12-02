// Google sign-in (OAuth 2.0 authorization-code flow) — shared helpers.
//
// The real Google account chooser needs a Google Cloud OAuth client
// (client ID + secret). Those live ONLY as Cloudflare secrets
// (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET); no credential is ever
// invented, hardcoded, or put in code/git. When they are not configured,
// the Google endpoints answer 501 with a clear Bengali+English message
// and the button surfaces it — never a broken redirect or a fake login.
//
// Flow:
//   GET  /api/auth/google          -> 302 to accounts.google.com (state in
//                                      an httpOnly short-lived cookie)
//   GET  /api/auth/google/callback -> validates state, exchanges the code,
//                                      fetches the Google profile,
//                                      find-or-creates the user by Gmail,
//                                      creates a per-device session and
//                                      hands the token to the browser in a
//                                      short-lived cookie that the client
//                                      moves into localStorage (see
//                                      public/js/auth.js claimGoogleToken).

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
export const GOOGLE_STATE_COOKIE = 'sr-google-oauth-state';
export const GOOGLE_TOKEN_COOKIE = 'sr-cnc-google-token';

/** The OAuth redirect URI Google must be told about (see docs/GOOGLE_LOGIN_SETUP.md). */
export function googleRedirectUri(request: Request): string {
  return `${new URL(request.url).origin}/api/auth/google/callback`;
}

/** `; Secure` only on https — local `wrangler pages dev` runs on http. */
export function secureFlag(request: Request): string {
  return new URL(request.url).protocol === 'https:' ? '; Secure' : '';
}

/** Read one cookie value from the request (or null). */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** The bilingual "not set up yet" message (used by both endpoints). */
export const GOOGLE_NOT_SETUP = {
  en: 'Google login is not set up yet. The owner still needs to connect a Google Cloud OAuth client — sign in with your username/email and password instead.',
  bn: 'Google লগইন এখনো সেটআপ করা হয়নি — মালিককে Google Cloud OAuth সেটআপ করতে হবে। আপাতত ইউজারনেম/জিমেইল ও পাসওয়ার্ড দিয়ে সাইন ইন করুন।',
} as const;
