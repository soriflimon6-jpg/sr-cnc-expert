# Google Login — one-time owner setup (free, no billing, no card)

The "Google দিয়ে লগইন" / "Continue with Google" button on the landing
page and the login page starts a real Google OAuth 2.0 sign-in: Google
shows the account chooser with all Gmail accounts on the device, and
picking one auto-creates (or signs into) an account under that Gmail's
name. No password is set on Google-created accounts.

That chooser needs a Google Cloud OAuth client (a client ID + secret).
**No such credential exists yet, and none is in the code or the repo.**
Until the steps below are done, the button shows a clear message instead
("Google লগইন এখনো সেটআপ করা হয়নি — ..." / "Google login is not set
up yet — ...") — never a broken redirect or a fake login.

## Steps (about 10 minutes, free)

1. **Google Cloud Console** — open <https://console.cloud.google.com>
   and sign in with the owner's Gmail (`soriflimon6@gmail.com`).
   Create a project (any name, e.g. `SR CNC EXPERT`). No billing is
   needed and no card is asked for — OAuth sign-in is free.
2. **OAuth consent screen** — left menu → *APIs & Services* →
   *OAuth consent screen* → choose **External** → fill App name
   (`SR CNC EXPERT`), User support email and Developer contact email
   (the owner's Gmail) → *Save and Continue*.
   - The app stays in **Testing** mode: that is fine for the owner and
     his people. In Testing mode Google only lets listed test users sign
     in, so go to *Audience* → *Test users* → *Add users* and add the
     owner's Gmail (`soriflimon6@gmail.com`) and anyone else who should
     be able to sign in with Google. (Publishing the app for everyone
     needs Google verification — a separate, later step, only if the
     public ever needs Google sign-in.)
   - Scopes: the app only asks for `openid email profile` (name +
     Gmail address) — nothing else.
3. **Create the OAuth client** — left menu → *APIs & Services* →
   *Credentials* → *Create Credentials* → *OAuth client ID* →
   Application type **Web application** → name it e.g.
   `SR CNC EXPERT web`.
   - Under **Authorised redirect URIs** add exactly this one:
     `https://sr-cnc-expert.pages.dev/api/auth/google/callback`
     (no trailing slash, no extra path).
   - Click *Create* and copy the **Client ID** and **Client secret**
     shown. (They can be seen again later under *Credentials*.)
4. **Store them as Cloudflare secrets** — on the computer where the
   repo lives, in the repo folder, run:
   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   # paste the Client ID when asked, press Enter
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   # paste the Client secret when asked, press Enter
   ```
   Then redeploy the site (a normal `git push` / Pages deploy). The
   values live only in Cloudflare — **never** in `wrangler.toml`,
   never in git, never in chat.
5. **Test** — open <https://sr-cnc-expert.pages.dev> logged out, tap
   *Continue with Google* → the Google account chooser appears → pick
   a Gmail → the site signs in under that Gmail's name.
   - Signing in with `soriflimon6@gmail.com` (or username
     `srlimonsharif`) makes that account **Admin automatically** — the
     server checks the same Admin allowlist as normal registration.
   - A Google-created account has **no password**. It signs in via
     Google; to also have a password, use *first-time password setup*
     on the login page with the Admin PIN.

## If Google login is not set up

- The button shows "Google লগইন এখনো সেটআপ করা হয়নি — সাইন ইন করুন
  বা অ্যাকাউন্ট খুলুন।" and nothing else happens.
- The server endpoint `GET /api/auth/google` answers **501** with the
  same message in English + Bengali.

## What the code does (for the builder)

- `functions/api/auth/google.ts` — builds the Google authorization URL
  (`accounts.google.com/o/oauth2/v2/auth`, `response_type=code`,
  `scope=openid email profile`, `prompt=select_account`) and redirects.
  A cryptographically random `state` is stored in a short-lived
  httpOnly cookie for CSRF protection.
- `functions/api/auth/google/callback.ts` — validates `state`, exchanges
  the code at `oauth2.googleapis.com/token`, fetches the profile from
  `openidconnect.googleapis.com/v1/userinfo`, requires `email_verified`,
  find-or-creates the user by Gmail (username from the Gmail local part,
  display name from the Google profile, `is_admin` via the allowlist),
  creates a per-device session with the existing session helper, and
  hands the token to the browser in a 120-second cookie that the client
  moves into `localStorage` and deletes. Invalid/missing `state` →
  400/403 and **no user is created**.
- `src/lib/google-oauth.ts` — shared constants/helpers (URLs, cookie
  names, redirect URI, the not-set-up message).
- No Google library/SDK is used — plain `fetch` to Google's endpoints.
