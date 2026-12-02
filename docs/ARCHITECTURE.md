# Architecture — SR CNC EXPERT public rebuild (Phase 5 + landing + auth security)

## Stack (all $0/month at this scale)

| Layer | Choice | Why |
|---|---|---|
| Hosting + static frontend | Cloudflare Pages | Free tier, global CDN, serves `public/` |
| API | Cloudflare Pages Functions (`functions/api/`) | Same deploy as Pages, TypeScript, D1 binding |
| Database | Cloudflare D1 (SQLite) | Free tier; 12 tables across `migrations/0001`–`0004` |
| Geometry | Parsed DXF polylines as JSON in D1 | No CAD server needed; exports generated on demand |
| Triangulation (STL) | `earcut` (MIT) | Small, maintained, runs in Workers |
| Fonts | Self-hosted woff2/TTF in `public/assets/fonts/` | No Google Fonts dependency at runtime |
| PWA | `manifest.webmanifest` + `sw.js` (v9) | App shell + previews cached; API never cached |
| i18n | One table, `public/js/i18n.js` (330 BN+EN keys) | Every page + script reads the same strings |
| Google login | Google OAuth 2.0, no SDK (plain `fetch`) | Free; needs the one-time owner setup in `docs/GOOGLE_LOGIN_SETUP.md` — NOT VERIFIED live without real credentials |

## Request flow

```
browser ──► Pages static (public/*) ──► /api/* ──► Pages Function ──► D1 (env.DB)
                                          │                 │
                                          │                 └─ geometry_json ──► toDxf / toSvg / toStl
                                          └─ /previews/*.svg (static, generated at seed time)
```

## What each phase contains

- **Phase 1** — Public library (`/library`) + design detail (`/design?id=…`),
  English-first with Bengali toggle. Real exports from stored geometry: DXF
  (R12, round-trippable), SVG, STL (extruded closed outlines — labelled
  honestly, never a carved relief). 2.5D/3D tabs show the SAME 2D geometry
  with an illustrative effect and a written disclaimer.
- **Phase 1b** — Final KHAN logo/banner everywhere, founder portrait, icons.
- **Phase 2** — Auth: register/login/me/logout, per-device sessions, PBKDF2
  password hashing (WebCrypto), first-password via Admin PIN, PIN setup/unlock
  (30-min token), Admin recognition by allowlist in `settings`
  (`soriflimon6@gmail.com`, `srlimonsharif`), Admin settings/users.
  No default Admin password/PIN; no seeded Admin account.
- **Phase 3** — Learning: public ratios endpoint (18 per-design + 7
  per-category W:H), Admin teaching library (video/guide link + written skill
  → candidate knowledge → tried → learned → approved skill library),
  learning feed, publish/unpublish for private designs. Seeded:
  25 knowledge rows, 9 teaching materials, private `LEARNSMALL1`.
- **Phase 4** — Admin panel (publish queue, learned, teaching, users,
  activity, requests, settings, backup, PIN), uploads (Admin all kinds;
  users personal DXF/SVG/STL only, photos rejected), projects, generation
  (measurement + learned-style), upload-permission requests, backup/restore,
  activity log. Home = 5 buttons; library moved to `/library`.
- **Phase 5** — i18n completion (one 330-key table; per-file STRINGS tables
  removed; auth.js clobbering bug fixed at the source; `auth-i18n-fix.js`
  deleted), offline (sw.js v9, current brand files/pages precached, downloads
  + uploads blocked offline with Bengali messages), Admin-private design fix
  (private designs: signed-in Admin only, 404 for everyone else), health
  `phase: 5`, full verification (`scripts/verify-phase5.sh`;
  `scripts/dom-smoke-test.mjs`).
- **Phase 5b (landing + auth security)** — Pre-login landing (banner → big
  gold Montserrat Bold name → short English-first description → Sign Up /
  Sign In / Google login → popular designs → contact; no nav/buttons before
  login); English default language; Google OAuth 2.0 (`functions/api/auth/
  google.ts` + `google/callback.ts`, `src/lib/google-oauth.ts` — 501 until
  the owner completes the free setup); migration 0004 (pre-seeded
  passwordless Admin, `sessions.expires_at`, `auth_attempts`); register-409
  for allowlisted identities; first-PIN bootstrap; downloads of public
  designs require a signed-in session (guests → 401); backup v2 with file
  BLOBs (5 MB/file, 25 MB total); dynamic `<title>` per language; About
  WhatsApp/call/email buttons; 44px tap targets; Teach link next to the
  Admin entrance (Admin-only).

## Auth rules (enforced server-side, never trust the client)

- Sessions are opaque random tokens (`sessions.id`); `last_seen_at` refreshes
  on use; **sessions expire after 30 days** (`sessions.expires_at`, sliding
  on each authenticated use); logout deletes only that token.
- The Admin account is **pre-seeded passwordless** (migration 0004:
  `soriflimon6@gmail.com` / `srlimonsharif`, `is_admin=1`). Registering an
  allowlisted email/username is refused with **409**. The owner activates
  the account by setting the first Admin PIN (unauthenticated first-PIN
  bootstrap while no PIN exists — first-come-wins by design, so the URL
  stays unlisted until the owner has set the PIN + password) and then the
  first password via `POST /api/auth/first-password`.
- Admin is recognised by `is_admin` on the users row, checked on EVERY Admin
  endpoint. Knowing the PIN alone never grants Admin: panel endpoints need a
  valid Admin session AND an unexpired unlock token (`x-admin-unlock`).
- Admin identity comes from the `settings` allowlist (`admin_emails` /
  `admin_usernames`, comma separated).
- Sensitive endpoints (login, first-password, PIN setup/unlock) rate-limit
  FAILED attempts only: 5 failures / 15 min / IP → 429, counted in D1
  (`auth_attempts`; the in-memory bucket is kept as an additional stricter
  fast path). Register is limited to 10 attempts / hour / IP.
- **Downloads require a signed-in session**: `GET /api/designs/:id/export`
  returns 401 for guests (public designs) — the design page prompts for
  login instead of a bare 401. Private designs: `GET /api/designs/:id` and
  `/export` return the design only to a signed-in Admin; guests and
  non-admin users get the same 404 as an unknown id. The list endpoint
  (`GET /api/designs`) only ever returns public designs.
- Backups never contain `password_hash` or `admin_pin_hash`; backup v2
  embeds uploaded file contents (BLOBs, 5 MB/file, 25 MB total) in `files`,
  and lists over-cap files in `excludedFiles`; restore strips secret keys
  if present.
- **Legacy Muse-app sessions/tokens are NOT carried over.** The public
  site has its own accounts; old Muse-app PINs/passwords do not work here.

## i18n rules (Phase 5 — the three that bit us)

1. **One toggle owner per page.** A page either owns its language toggle
   (`window.SR_LANG_TOGGLE_OWNED = true` at parse time) or lets `auth.js`
   own it (login, teach). Two toggling handlers on one button double-toggle.
2. **One `LANG` global.** Page scripts must NOT declare top-level
   `var LANG` (it shares `window.LANG` with `auth.js`); use `window.SR_LANG`
   or a page-prefixed name (`ADMIN_LANG`, `TEACH_LANG`).
3. **Dynamic elements must not carry `data-i18n`.** `SR_SET_LANG` rewrites
   every `[data-i18n]` element; dynamic areas (e.g. the Admin gate) are
   re-rendered by their own script on `sr-lang-changed`.
4. **English is the default.** `window.SR_LANG` defaults to `en`; the
   toggle switches to Bengali and the choice is stored. `SR_SET_LANG()`
   also swaps `document.title` from the `page.title.*` keys (the static
   `<title>` is English; the design page re-applies its design-name title
   on `sr-lang-changed`).

## Offline rules (owner's rules, Phase 5)

- Full work needs internet. Offline: open the app and view cached
  pages/designs only — no sharing, no file download, no upload.
- Upload is Admin-only; users may upload only COMPLETE design files
  (DXF/SVG/STL) as personal storage. Users may NOT upload photos.
- The service worker never caches API responses. Downloads are blocked
  client-side while offline with a Bengali message.

## Cloudflare free-tier limits that matter (snapshot, Nov 2026 — re-check
Cloudflare's own pricing/limits pages before relying on these; they change)

| Layer | Free-tier limit | What it means for this site |
|---|---|---|
| Pages — static files | Unlimited requests, unlimited bandwidth | The banner, previews, CSS/JS cost nothing per request. |
| Pages Functions / Workers | 100,000 requests/day (shared across the account, resets 00:00 UTC); 10 ms CPU per request | Every `/api/*` call counts. 1–2 users will never approach this; the 10 ms CPU cap is the real edge — heavy geometry work must stay small per request. |
| Pages — builds | 500 builds/month, 1 at a time; 20,000 files/site; 25 MiB per file | Plenty for this repo (89 files at deploy). |
| D1 | 5,000,000 rows read/day; 100,000 rows written/day; 5 GB total storage; 500 MB per database; 10 databases/account | Reads dominate here (library/detail/export queries). Writes are small (sessions, activity, uploads). The 100k writes/day cap is the one to watch if activity logging grows. |
| D1 row size | 100 KB max per row is NOT the constraint here — geometry is chunked in the seed, not in D1 rows at runtime | `seed.sql` is too big for `d1 execute` for a different reason (statement size); use `seed/seed-chunked.sql`. |

If any limit is ever hit, the site does not silently degrade: Workers
return an error (over-quota requests fail) and D1 queries fail until the
daily window resets. The owner must never enable billing to fix this
without an explicit decision.

## Honest limitations (do not remove without fixing the code)

1. **Units unknown.** Every source DXF is unitless (`$INSUNITS = 0`). Bounds are
   shown as bare numbers with an "একক অজানা / units unknown" badge. Never
   assume mm or inch; the owner must confirm the unit per file before CNC use.
2. **STL is an extrusion, not a relief.** Closed outlines are extruded at a
   chosen thickness (default 18 source units). Open polylines are skipped and
   counted in the `x-sr-cnc-skipped-open-contours` header. Not a carved 2.5D relief.
3. **Geometry is simplified.** Douglas–Peucker at 0.05% of the bounding
   diagonal (~92% of vertices removed). Bounds are exact; fine carving detail
   is approximate. The raw DXFs remain the owner's source of truth.
4. **Rate limiting is best-effort.** The in-memory bucket does not survive
   across Workers isolates (local `wrangler pages dev` shows the same effect:
   burst totals vary run to run, though 429s are always observed once the
   budget is hit). Production needs Cloudflare Rate Limiting rules.
5. **Local D1 ≠ remote D1.** Local verification used wrangler's local SQLite.
   Remote D1 has migration 0001 + the 18 designs only; 0002–0004 and the
   learning seed are not applied remotely yet (see README "Next deploy").
   Migration 0004 MUST be applied remotely at deploy time — the code
   depends on the pre-seeded Admin, `sessions.expires_at` and
   `auth_attempts`.
6. **Photo-to-design, automatic CAD tracing, automatic video analysis,
   STEP/G-code/OBJ export are NOT implemented.** The UI and API say so
   honestly (disabled button / 400 with a Bengali message). The "learning"
   that exists is: ratios from stored geometry, Admin-written skill
   descriptions filed as knowledge, and new designs generated by scaling
   stored geometry.
7. **Service-worker offline behaviour was verified code-level only** (precache
   list URLs all 200; offline guards in the JS). No real-browser offline
   session was possible in this environment.
8. **Visual rendering was verified with jsdom (DOM), not pixels.** A real
   phone/desktop browser check is still owed before judging the UI.
9. **Google login is NOT VERIFIED live.** No Google OAuth client exists
   yet; the button shows a clear "not set up yet" message and the endpoint
   answers 501 until the owner completes the one-time free setup in
   `docs/GOOGLE_LOGIN_SETUP.md`.
10. **The pre-login landing has no language toggle.** Guests see the
    English-first description with the Bengali line second; the toggle
    appears after login.

## File map

```
wrangler.toml            Pages + D1 binding (database_id is the REAL remote id)
package.json             scripts: dev, db:migrate:local, db:seed:local, typecheck, test:smoke
migrations/0001_init.sql D1 schema (9 tables)
migrations/0002_auth.sql settings (Admin allowlist) + admin_unlocks
migrations/0003_uploads.sql user_files (BLOBs) + designs.provenance
migrations/0004_admin_seed.sql pre-seeded passwordless Admin + sessions.expires_at + auth_attempts (apply remotely at deploy time)
docs/GOOGLE_LOGIN_SETUP.md one-time free Google OAuth setup (owner step; NOT VERIFIED live)
seed/                    designs.json, geometry/*.json, seed.sql, seed-chunked.sql,
                         learning-seed.sql, seed-report.json/.md (raw DXFs NOT in repo)
                         — run seed-chunked.sql, never seed.sql (SQLITE_TOOBIG)
scripts/                 seed_parse.py, learning_seed.py,
                         dom-smoke-test.mjs,
                         verify-phase5.sh (curl checks),
                         cleanup-test-data.sh (wipe test data from LOCAL D1, then re-seed the Admin)
src/lib/                 geometry.ts (DXF/SVG/STL), validation.ts, file-parse.ts,
                         dxf-parse.ts, rate-limit.ts, env.ts, auth.ts, crypto.ts,
                         activity.ts, catalog.ts, learn.ts, learn-bridge.ts, backup.ts
functions/api/           health, designs (list), designs/[id], designs/[id]/export,
                         categories, learn/ratios, generate,
                         auth/{register,login,logout,me,first-password,google,google/callback},
                         admin/{activity,backup,backup/restore,designs,designs/[id]/publish,
                                feed,learned,learned/[id]/publish,pin-setup,pin-unlock,
                                settings,teach,teach/[id]/status,teaching,
                                upload-requests,upload-requests/[id]/decide,users},
                         uploads/{index,mine,[id]/download}, upload-requests,
                         projects, projects/[id]
public/                  index.html, library.html, design.html, login.html,
                         admin.html, teach.html, upload.html, projects.html,
                         new-design.html, css/, js/ (i18n + auth + home + library +
                         design + admin + teach + upload + projects + new-design +
                         learn), manifest.webmanifest, sw.js (v9),
                         assets/brand (logo/banner/icons), assets/fonts (self-hosted),
                         previews/*.svg (generated) + *.png (owner renders)
```

## What is actually built vs not (replaces the old "Intentionally NOT built" section)

Built and verified locally (see README verification table): everything in
"What each phase contains" above, plus the Phase 5 fixes. NOT built:
photo-to-design, automatic CAD tracing, image recovery, automatic video
analysis, STEP/G-code/OBJ export, real 3D models, floral/rose/jali pattern
generation, self-validation/repair of CAD files. Any of those must be built
and verified before being claimed.
