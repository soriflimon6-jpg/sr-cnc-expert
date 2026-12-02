import type { Env } from '../../../src/lib/env';
import { error } from '../../../src/lib/env';
import { newToken } from '../../../src/lib/crypto';
import {
  GOOGLE_AUTH_URL,
  GOOGLE_NOT_SETUP,
  GOOGLE_STATE_COOKIE,
  googleRedirectUri,
  secureFlag,
} from '../../../src/lib/google-oauth';

// GET /api/auth/google — start Google sign-in (OAuth 2.0 authorization
// code flow). Sets a short-lived httpOnly `state` cookie (CSRF protection)
// and redirects to Google's account chooser (prompt=select_account, so
// the device's Gmail accounts are offered and picking one signs in).
// No GOOGLE_CLIENT_ID configured -> 501 with a clear Bengali+English
// message (never a broken redirect or a fake login). No credential is
// invented or hardcoded — the client ID comes only from the
// GOOGLE_CLIENT_ID Cloudflare secret (see docs/GOOGLE_LOGIN_SETUP.md).
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const { env, request } = context;
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return error(GOOGLE_NOT_SETUP.en, GOOGLE_NOT_SETUP.bn, 501);
  }
  const state = newToken();
  const query = [
    `client_id=${encodeURIComponent(clientId)}`,
    `redirect_uri=${encodeURIComponent(googleRedirectUri(request))}`,
    'response_type=code',
    `scope=${encodeURIComponent('openid email profile')}`,
    'prompt=select_account',
    `state=${encodeURIComponent(state)}`,
  ].join('&');
  const headers = new Headers({ location: `${GOOGLE_AUTH_URL}?${query}` });
  headers.append(
    'set-cookie',
    `${GOOGLE_STATE_COOKIE}=${state}; HttpOnly; Path=/api/auth/google; Max-Age=600; SameSite=Lax${secureFlag(request)}`,
  );
  return new Response(null, { status: 302, headers });
}
