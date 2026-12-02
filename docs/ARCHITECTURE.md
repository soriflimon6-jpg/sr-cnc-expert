# Architecture — SR CNC EXPERT public rebuild (Phases 1–5)

## Stack (all $0/month at this scale)

| Layer | Choice | Why |
|---|---|---|
| Hosting + static frontend | Cloudflare Pages | Free tier, global CDN, serves `public/` |
| API | Cloudflare Pages Functions (`functions/api/`) | Same deploy as Pages, TypeScript, D1 binding |
| Database | Cloudflare D1 (SQLite) | Free tier; 11 tables across `migrations/0001`–`0003` |
| Geometry | Parsed DXF polylines as JSON in D1 | No CAD server needed; exports generated on demand |
| Triangulation (STL) | `earcut` (MIT) | Small, maintained, runs in Workers |
| Fonts | Self-hosted woff2/TTF in `public/assets/fonts/` | No Google Fonts dependency at runtime |
| PWA | `manifest.webmanifest` + `sw.js` (v5) | App shell + previews cached; API never cached |
| i18n | One table, `public/js/i18n.js` (310 BN+EN keys) | Every page + script reads the same strings |

## Request flow

```
browser ──► Pages static (public/*) ──► /api/* ──► Pages Function ──► D1 (env.DB)
                                          │                 │
                                          │                 └─ geometry_json ──► toDxf / toSvg / toStl
                                          └─ /previews/*.svg (static, generated at seed time)
```

## What each phase contains

- **Phase 1** — Public library (`/library`) + design detail (`/design?id=…`),
  Bengali-first with English toggle. Real exports from stored geometry: DXF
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
- **Phase 5** — i18n completion (one 310-key table; per-file STRINGS tables
  removed; auth.js clobbering bug fixed at the source; `auth-i18n-fix.js`
  deleted), offline (sw.js v5, current brand files/pages precached, downloads
  + uploads blocked offline with Bengali messages), Admin-private design fix
  (private designs: signed-in Admin only, 404 for everyone else), health
  `phase: 5`, full verification (`scripts/verify-phase5.sh`, 93 checks;
  `scripts/dom-smoke-test.mjs`, 37 checks).

## Auth rules (enforced server-side, never trust the client)

- Sessions are opaque random tokens (`sessions.id`); `last_seen_at` refreshes
  on use; logout deletes only that token.
- Admin is recognised by `is_admin` on the users row, checked on EVERY Admin
  endpoint. Knowing the PIN alone never grants Admin: panel endpoints need a
  valid Admin session AND an unexpired unlock token (`x-admin-unlock`).
- Admin identity comes from the `settings` allowlist (`admin_emails` /
  `admin_usernames`, comma separated). No Admin account is seeded.
- Sensitive endpoints (login, first-password, PIN setup/unlock) rate-limit
  FAILED attempts only: 5 failures / 15 min / IP → 429.
- Private designs: `GET /api/designs/:id` and `/export` return the design
  only to a signed-in Admin; guests and non-admin users get the same 404 as
  an unknown id. The list endpoint (`GET /api/designs`) only ever returns
  public designs.
- Backups never contain `password_hash` or `admin_pin_hash`; `user_files`
  export as metadata only (no BLOBs); restore strips secret keys if present.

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

## Offline rules (owner's rules, Phase 5)

- Full work needs internet. Offline: open the app and view cached
  pages/designs only — no sharing, no file download, no upload.
- Upload is Admin-only; users may upload only COMPLETE design files
  (DXF/SVG/STL) as personal storage. Users may NOT upload photos.
- The service worker never caches API responses. Downloads are blocked
  client-side while offline with a Bengali message.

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
   Remote D1 has migration 0001 + the 18 designs only; 0002+0003 and the
   learning seed are not applied remotely yet (see README "Next deploy").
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

## File map

```
wrangler.toml            Pages + D1 binding (database_id is the REAL remote id)
package.json             scripts: dev, db:migrate:local, db:seed:local, typecheck, test:smoke
migrations/0001_init.sql D1 schema (9 tables)
migrations/0002_auth.sql settings (Admin allowlist) + admin_unlocks
migrations/0003_uploads.sql user_files (BLOBs) + designs.provenance
seed/                    designs.json, geometry/*.json, seed.sql, seed-chunked.sql,
                         learning-seed.sql, seed-report.json/.md (raw DXFs NOT in repo)
scripts/                 seed_parse.py, learning_seed.py,
                         dom-smoke-test.mjs (37 checks),
                         verify-phase5.sh (93 curl checks),
                         cleanup-test-data.sh (wipe test data from LOCAL D1)
src/lib/                 geometry.ts (DXF/SVG/STL), validation.ts, file-parse.ts,
                         dxf-parse.ts, rate-limit.ts, env.ts, auth.ts, crypto.ts,
                         activity.ts, catalog.ts, learn.ts, learn-bridge.ts, backup.ts
functions/api/           health, designs (list), designs/[id], designs/[id]/export,
                         categories, learn/ratios, generate,
                         auth/{register,login,logout,me,first-password},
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
                         learn), manifest.webmanifest, sw.js (v5),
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
