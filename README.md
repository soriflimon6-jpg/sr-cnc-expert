# SR CNC EXPERT — Public Rebuild (Phases 1–5)

**Owner:** SR Limon Sharif · **Status:** Phases 1–5 built and verified locally — NOT deployed yet.
The live site (https://sr-cnc-expert.pages.dev) is still the Phase 1 build; see
[Next deploy](#next-deploy) for the exact steps to ship this version.
**Stack:** Cloudflare Pages + Workers + D1, TypeScript, $0/month at this scale.
**Source spec:** the Master Blueprint (`~/workspace/your_files/SR_CNC_EXPERT_Master_Blueprint.md`)
and the current Muse app (slug `sr-cnc-expert`), which cannot be made public
(platform rule: only static artifacts can be published).

> **Units are UNKNOWN.** Every source DXF is unitless (`$INSUNITS = 0`). The app
> shows bounds as bare numbers with an "একক অজানা / units unknown" badge and
> never assumes mm or inch. Do not run a file on a CNC machine until the owner
> confirms the unit for that file.

## What is built (Phases 1–5)

| Phase | What it is |
|---|---|
| 1 | Public library + real CAD export: 18 real designs parsed from the owner's DXF files, Bengali-first library, design detail (2D real, 2.5D/3D honestly labelled illustrative), DXF/SVG/STL export generated from stored geometry. |
| 1b | Final KHAN logo/banner everywhere (recomposed mobile banner, founder portrait, icons), brand colours/fonts. |
| 2 | Auth/Admin: register/login, per-device sessions, first-password via Admin PIN, PIN setup/unlock, Admin recognition by allowlist (soriflimon6@gmail.com / srlimonsharif), Admin settings/users, rate limits; PBKDF2-SHA256 via WebCrypto. No default Admin password/PIN anywhere. |
| 3 | Learning system: learned ratios (per-design + per-category), Admin teaching library (video/guide links → candidate knowledge → tried → learned → approved skill library), learning feed, publish/unpublish of private designs (LEARNSMALL1 seeded private). |
| 4 | Admin panel + uploads + dashboard: 5-button home, library moved to `/library`, Admin-only photo/learning/backup uploads, customer personal DXF/SVG/STL storage (photos rejected with a Bengali message), projects, measurement/learned-style generation, upload-permission requests, backup/restore, activity log. |
| 5 | i18n completion + offline + fixes + full verification: all 310 BN+EN strings in one table (`public/js/i18n.js`); the auth.js i18n-clobbering bug fixed at the source (workaround file deleted); service worker v5 with the current brand files/pages; Admin-private design gap fixed (private designs need a signed-in Admin, everyone else gets the same 404); `scripts/verify-phase5.sh` (93 checks) + extended DOM smoke test (37 checks), both green locally. |

## Pages

| Route | What it is |
|---|---|
| `/` | Home: banner, online/offline indicator + offline banner, exactly 5 big buttons (All Designs, Upload, Categories, My Projects, Build a New Design), upload-permission request form, About + founder portrait, contact card. No designs load here. |
| `/library` | Design library: 18 public designs, 7 category chips, search, counts. `?category=almari` pre-selects a category. |
| `/design?id=…` | Design detail: real SVG preview, original render PNG, bounds/entities, DXF/SVG/STL downloads, 2D / 2.5D / 3D tabs (2.5D/3D are the same geometry with an illustrative effect + written disclaimer). Downloads are blocked while offline. |
| `/login` | Sign in / create account / first-time password setup (Admin PIN). |
| `/admin` | Admin panel (Admin + PIN unlock): publish queue, learned library + feed, teaching materials, users, activity, upload requests, settings, backup export/restore, PIN setup. Guests/non-admins see a denial and no data is fetched. |
| `/teach` | Admin-only "teach the software": paste a video/guide link + skill description. Automatic video analysis is NOT implemented — the written skill is the basis of learning (stated on the page). |
| `/upload` | Uploads: Admin sees all kinds (design/photo/learning/backup); signed-in users see design files only (DXF/SVG/STL, max 25 MB). Blocked offline. |
| `/projects` | The signed-in user's projects + own uploaded files (with downloads). |
| `/new-design` | Build a design from measurements, in a learned style, or (honestly disabled) from a photo. New designs start private. |

## Quick start (local)

```bash
npm install
npm run db:migrate:local   # apply migrations/0001+0002+0003 to local D1
# seed the 18 designs (chunked file — plain seed.sql fails SQLITE_TOOBIG):
npx wrangler d1 execute sr-cnc-expert --local --file=seed/seed-chunked.sql
# seed learning data (25 knowledge + 9 teaching + LEARNSMALL1, idempotent):
npx wrangler d1 execute sr-cnc-expert --local --file=seed/learning-seed.sql
npm run dev                # wrangler pages dev → http://localhost:8788
```

Other commands:

```bash
npm run typecheck          # tsc --noEmit
npm run test:smoke         # headless DOM smoke test (needs `npm run dev` running)
bash scripts/verify-phase5.sh   # full curl verification (needs dev server; see below)
bash scripts/cleanup-test-data.sh  # wipe test users/sessions/uploads from LOCAL D1
```

Requirements: Node 18+ (tested on Node v24.22.1, npm 10.9.4), Python 3 + `ezdxf`
only for the DXF round-trip check in `verify-phase5.sh`
(`python3 -m venv /tmp/ezdxf-venv && /tmp/ezdxf-venv/bin/pip install ezdxf`;
if ezdxf is missing that one check SKIPs instead of failing).

## Re-running the seed parser

The raw DXFs (~111 MB, 19 files) are the owner's source files in
`~/workspace/user/files/` and are **not** in this repo (see `.gitignore`).
The seed pipeline parses them into compact geometry + SVG previews:

```bash
python3 -m venv /tmp/ezdxf-venv && /tmp/ezdxf-venv/bin/pip install ezdxf
/tmp/ezdxf-venv/bin/python scripts/seed_parse.py
```

Outputs: `seed/designs.json`, `seed/geometry/*.json` (2.2 MB total),
`public/previews/*.svg`, `seed/seed.sql`, `seed/seed-chunked.sql`,
`seed/seed-report.json` + `seed/seed-report.md`.

Why two SQL files: wrangler's `d1 execute` path rejects SQL statements over
~100 KB (`SQLITE_TOOBIG`). `seed.sql` has one INSERT per design (up to 220 KB)
and is the human-readable canonical seed; **`seed-chunked.sql` is the one to
run** — it inserts each design's geometry in ~40 KB literal chunks
(DELETE + INSERT + `UPDATE … || chunk`, idempotent, safe to re-run).

Verified seed facts: 19 files → 18 unique (SHA-256;
`CNC_EXPERT_WORDOFF_165__1.dxf` is a byte-identical duplicate of
`CNC_EXPERT_WORDOFF_165.dxf`); all AutoCAD R12 (`AC1009`), units 0;
15,943 entities (almost all `POLYLINE`; `KHAT_775` also has 17 `CIRCLE`s);
1,152,430 raw vertices → 97,883 kept after Douglas–Peucker simplification
(0.05% of bounding diagonal); bounds computed from original vertices, so
exported bounds match the source exactly. Full per-file table:
[`seed/seed-report.md`](seed/seed-report.md).

Learning seed (`seed/learning-seed.sql`, generated by `scripts/learning_seed.py`):
25 knowledge rows (18 per-design + 7 per-category ratios), 9 teaching
materials (starter tutorials), and `LEARNSMALL1` — a small private learned
design built from SHOWCASE + KABINET80 geometry (7 closed contours, 22.74 × 38).
Idempotent: safe to run twice; the public library stays at 18 until an Admin
publishes a private design.

## D1 schema

| Migration | Tables / changes |
|---|---|
| `migrations/0001_init.sql` | `users`, `sessions`, `designs`, `knowledge`, `learned_designs`, `teaching_materials`, `projects`, `upload_requests`, `activity` |
| `migrations/0002_auth.sql` | `settings` (Admin allowlist seeded: `soriflimon6@gmail.com`, `srlimonsharif`; `admin_pin_hash` NOT seeded), `admin_unlocks` (30-min PIN unlock tokens) |
| `migrations/0003_uploads.sql` | `user_files` (uploaded files as BLOBs, private by default), `designs.provenance` (`measurement` \| `learned-style` \| `upload`, NULL for the 18 seeded designs) |

## API (Pages Functions, `functions/api/`)

Auth: `Authorization: Bearer <token>`. Admin panel endpoints additionally need
`x-admin-unlock: <token>` from `POST /api/admin/pin-unlock`. Private designs
(`visibility = 'private'`) are readable/exportable only by a signed-in Admin;
everyone else gets the same 404 as an unknown id (existence is never leaked).

| Endpoint | What it does |
|---|---|
| `GET /api/health` | `{status, phase: 5, db}` + D1 connectivity check |
| `GET /api/designs` | Public designs, `?category=` filter; no geometry payload |
| `GET /api/categories` | 7 categories with public counts |
| `GET /api/designs/:id` | One design incl. full stored geometry (Admin-only for private designs) |
| `GET /api/designs/:id/export?format=dxf\|svg\|stl&thickness=18` | **Real file** generated from stored geometry; `Content-Disposition: attachment`. STL extrudes closed outlines at `thickness` (1–100, default 18) and reports `x-sr-cnc-extruded-contours`, `x-sr-cnc-skipped-open-contours`, `x-sr-cnc-triangles`, `x-sr-cnc-units: unknown`. Rate limit: 30 exports/min/IP (best-effort, in-memory). |
| `GET /api/learn/ratios` | Public learned ratios: per-design W:H + per-category means (18 + 7) |
| `POST /api/auth/register` | `{displayName, username, password, email?, phone?}` → `{token, user}`; `isAdmin` iff the email/username is on the Admin allowlist |
| `POST /api/auth/login` | `{identifier, password}` → `{token, user}`; 5 failed attempts / 15 min / IP → 429 |
| `GET /api/auth/me` | Current user from the Bearer token |
| `POST /api/auth/logout` | Deletes only that session token |
| `POST /api/auth/first-password` | `{identifier, pin, newPassword}` — sets the password of a passwordless account; unknown id 404, already-has-password 400, wrong PIN 401 |
| `POST /api/admin/pin-setup` | Admin only. First time `{newPin}` sets the PIN; later `{oldPin, newPin}` changes it |
| `POST /api/admin/pin-unlock` | Admin only. `{pin}` → `{unlockToken}` (30 min, `x-admin-unlock`) |
| `GET /api/admin/settings` | Admin + unlock. `{adminEmail, adminUsername, adminGmails[]}` (never any hash) |
| `POST /api/admin/settings` | Admin + unlock. Change primary Admin email/username, add/remove an Admin Gmail |
| `GET /api/admin/users` | Admin + unlock. User list (no password hashes) |
| `GET /api/admin/activity` | Admin + unlock. Recent activity log |
| `GET /api/admin/feed` | Admin + unlock. Learning feed |
| `GET /api/admin/learned` | Admin + unlock. Learned designs + approved knowledge |
| `GET /api/admin/designs?visibility=private\|public\|all` | Admin + unlock. Publish review queue source |
| `POST /api/admin/designs/:id/publish` | Admin + unlock. Publish a private design (no body) |
| `POST /api/admin/learned/:id/publish` | Admin + unlock. `{visibility: 'public' \| 'private'}` — publish/unpublish any design |
| `GET /api/admin/teaching` | Admin + unlock. Teaching materials list |
| `POST /api/admin/teach` | Admin + unlock. `{title, url, skill}` → teaching material (pending) + candidate knowledge row |
| `POST /api/admin/teach/:id/status` | Admin + unlock. `{status: 'tried' \| 'learned'}` — advances a material (learned files it into the approved skill library) |
| `GET /api/admin/upload-requests` | Admin + unlock. Upload-permission requests |
| `POST /api/admin/upload-requests/:id/decide` | Admin + unlock. `{status: 'approved' \| 'rejected'}` (pending only) |
| `GET /api/admin/backup` | Admin + unlock. Full JSON backup — **never contains `password_hash` or `admin_pin_hash`**; `user_files` are metadata only, no BLOBs |
| `POST /api/admin/backup/restore` | Admin + unlock. Multipart backup JSON file; upserts rows, strips any secret keys if present |
| `POST /api/uploads` | Signed-in user. Multipart `file` + `kind` (`design` \| `photo` \| `learning` \| `backup`) + `category?`. Admin: all kinds. Users: design files only (DXF/SVG/STL, max 25 MB); photos rejected 400 with a Bengali message; other kinds 403. Design files are parsed and stored as a new private design + `user_files` row; learning is attempted best-effort |
| `GET /api/uploads/mine` | Own uploaded files (metadata only) |
| `GET /api/uploads/:id/download` | Own file download (Bearer; fetch+blob on the client) |
| `POST /api/upload-requests` | Signed-in user. `{reason}` → pending request for the Admin |
| `GET /api/projects` | Own projects + own uploaded files |
| `POST /api/projects` | `{name, designId?, dimensionsJson?}` → project (draft) |
| `DELETE /api/projects/:id` | Delete own project |
| `POST /api/generate` | Signed-in user. `mode: 'measurement'` (W×H rectangle + border + motif, real geometry) or `'learned-style'` (source design geometry scaled to the new size). `'photo'` → 400, honestly not implemented. Results are private designs |

DXF export is AutoCAD R12 (`AC1009`, `$INSUNITS 0`) and round-trips through
ezdxf. SVG export is a standalone document from the same geometry. STL is an
**extrusion of the 2D outline, not a carved relief** — the UI and the STL
header say so.

## i18n (Phase 5)

All 310 user-facing strings (BN + EN) live in one table, `public/js/i18n.js`
(`window.SR_I18N`, `window.SR_T()`, `window.SR_SET_LANG()`). Static labels use
`data-i18n` / `data-i18n-ph` / `data-i18n-html` (link sentences) /
`data-i18n-aria`; dynamic strings call `SR_T()`. No per-file STRINGS tables
remain. Language is Bengali-first, stored in `localStorage` (`sr-cnc-lang`).

Two rules that bit us (do not reintroduce):
- **One toggle owner per page.** Each page either owns its language toggle
  (sets `window.SR_LANG_TOGGLE_OWNED = true` at parse time) or lets
  `auth.js` own it (login, teach). Two toggling handlers on one button
  double-toggle.
- **One `LANG` global.** Page scripts must NOT declare top-level `var LANG`
  (it shares `window.LANG` with `auth.js`); use `window.SR_LANG` or a
  page-prefixed name (`ADMIN_LANG`, `TEACH_LANG`).
- **Dynamic elements must not carry `data-i18n`.** `SR_SET_LANG` rewrites
  every `[data-i18n]` element — a dynamic area (e.g. the Admin gate, which
  `admin.js` fills with a sign-in link) would be wiped on every render.
  Dynamic areas are re-rendered by their own script on `sr-lang-changed`.

## Offline (Phase 5)

- Service worker `public/sw.js` (`sr-cnc-expert-v5`) precaches the app shell:
  all 9 pages, all JS/CSS, the manifest, and the current brand files
  (`logo-final.webp`, `banner-final.webp`, `banner-mobile-final.webp`,
  `founder-portrait.webp`, `favicon.png`, `icon-192.png`, `icon-512.png`).
  API responses are never cached. Old caches are wiped on activate.
- Offline is **view-only**: the header shows ● অফলাইন + an offline banner;
  design download links are blocked with a Bengali message; upload buttons
  are disabled and upload/request forms refuse to submit offline; cached
  pages/designs still open.
- Honest limit: service-worker install/offline behaviour was verified
  code-level (precache list URLs all 200; offline guards in the JS) — a
  real-browser offline session was not possible in this environment.

## Security posture

- No secrets anywhere in the repo; no default Admin password/PIN.
- Passwords: PBKDF2-SHA256 via WebCrypto; PIN: PBKDF2 hash in `settings`.
- Admin is recognised server-side (`is_admin` on the users row, checked on
  every Admin endpoint). Knowing the PIN alone never grants Admin: panel
  endpoints need a valid Admin session AND an unexpired unlock token.
- Upload validation (size limits, magic-byte sniffing, DXF/SVG/STL parsing)
  is enforced server-side.
- Rate limits are best-effort and in-memory (see Architecture).

## What is NOT built (honest list)

- **Photo-to-design**: not implemented. The button is disabled and the API
  returns 400 with an honest Bengali message. No fake geometry is ever made
  from a photo.
- **Automatic CAD tracing / image recovery**: not implemented.
- **Automatic video analysis**: not implemented. The Admin writes the skill
  description; that text is what the software "learns" for now.
- **STEP / G-code / OBJ export**: not implemented (DXF/SVG/STL only).
- **Real 3D models**: there are none. STL is a 2D-outline extrusion; the
  2.5D/3D tabs are illustrative effects on the same 2D geometry, labelled so.
- **Floral/rose/jali pattern generation**: not implemented as a generator;
  patterns exist only as geometry inside the seeded designs.
- **Automatic video processing workflow, image recovery with approval,
  self-validation/repair of CAD files**: not implemented (beyond upload
  parsing/validation).
- Units remain unknown for every seeded design; measurement reuse needs the
  unit confirmed per file.

## <a id="next-deploy"></a>Next deploy (remote is still Phase 1)

The remote D1 already has migration 0001 + the 18 designs; the live Pages
deployment is the Phase 1 build. To ship Phases 1b–5 (no money, no billing):

```bash
# 1. Apply the two newer migrations to the REMOTE database:
wrangler d1 migrations apply sr-cnc-expert --remote   # 0002_auth + 0003_uploads
# 2. Seed the learning data remotely (idempotent):
wrangler d1 execute sr-cnc-expert --remote --file=seed/learning-seed.sql
# 3. Deploy the site:
wrangler pages deploy public
# 4. Smoke-test the live URL: /api/health (phase 5), /api/designs = 18,
#    one DXF download, BN/EN toggle, manifest.
```

Do NOT delete/rotate the Cloudflare API token or the GitHub PAT until the
push + deploy are done — they are still needed. After the deploy, the owner
must register **fresh** on the public site (`soriflimon6@gmail.com` or
`srlimonsharif` — seeded as Admin), set the Admin PIN first, then set the
password. The old Muse-app PIN/password do NOT carry over.

## Local verification (Phase 5, actually run 2026-12-02, Node v24.22.1, wrangler 4.170.0)

Commands: `npx tsc --noEmit`; `npm run db:migrate:local`;
`npx wrangler d1 execute sr-cnc-expert --local --file=seed/seed-chunked.sql`;
`seed/learning-seed.sql` twice; `npx wrangler pages dev public --port 8791`;
`bash scripts/verify-phase5.sh` (93 checks); `node scripts/dom-smoke-test.mjs`
(37 checks); `bash scripts/cleanup-test-data.sh` afterwards (local D1 back to
19 designs / 25 knowledge / 9 teaching / 0 users).

| Check | Result |
|---|---|
| Typecheck `npx tsc --noEmit` | **PASS** (exit 0) |
| Migrations 0001+0002+0003 local | **PASS** (already applied) |
| Seed chunked (18 designs) + learning seed ×2 (idempotent) | **PASS** — 19 designs (18 public + LEARNSMALL1 private), 25 knowledge, 9 teaching, 1 learned |
| Health | **PASS** — `{"status":"ok","phase":5,"db":"ok"}` |
| Library 18 / categories 7 / detail khat889 (1522 polylines) | **PASS** |
| DXF export → ezdxf re-open (476,650 B, AC1009, 1522 POLYLINEs, bounds match) | **PASS** |
| SVG export (317,510 B, valid XML) / STL export (306 extruded, units unknown) | **PASS** |
| Error paths (format=pdf 400, unknown id 404, bad id chars 400) | **PASS** |
| Admin-private fix: guest detail/export LEARNSMALL1 → 404 (generic message, no leak); non-admin user → 404; Admin → 200 with geometry (7 polylines); Admin DXF export → 200, re-opens in ezdxf (AC1009, 7 POLYLINEs) | **PASS** |
| Register Admin (allowlist → isAdmin) + normal user; login/me/logout; wrong password 401; guest admin-endpoint 401; non-admin 403 | **PASS** |
| PIN setup (first time) + re-setup without old PIN 400; PIN unlock ok + wrong PIN 401; settings (needs unlock; without unlock 403) | **PASS** |
| First-password: unknown id 404, already-has-password 400, wrong PIN 401, success 200 + new login works | **PASS** |
| Ratios 18 + 7; teach create → tried → learned; publish toggle 18 ↔ 19; feed non-empty | **PASS** |
| Admin DXF upload 201; user DXF upload 201; user JPG upload 400 with Bengali photo-rejection | **PASS** |
| Projects create/list/delete | **PASS** |
| Generate measurement + learned-style 201; photo mode 400 with honest message | **PASS** |
| Upload request create + Admin approve | **PASS** |
| Backup: no `password_hash`/`admin_pin_hash`; restore round-trip counts match the dump | **PASS** |
| Export rate limit (burst: 429s observed, 200s ≤ 30) | **PASS** |
| Login rate limit (burst: 429s observed after failures) | **PASS** |
| DOM smoke (37 checks): home 5 buttons + no grid; library 18 cards, `?category=almari` → 2, search খাট → 8; detail loads; login loads; admin/teach guest denial (incl. gate link surviving an EN toggle); BN→EN toggle on home + library; library h1 is the real string, never the literal key `home.title` | **PASS** (37/37) |
| Service-worker precache: all 30 listed URLs return 200; no `/js/app.js`, no stale brand paths | **PASS** |

**Bugs found and fixed in Phase 5:** (1) the Admin-private gap above;
(2) `admin.js` had a pre-existing syntax error (missing `)` in the upload-requests
render — the whole Admin script could not parse); (3) the auth.js i18n clobbering
bug, fixed at the source (workaround file deleted); (4) a shared-`window.LANG`
double-toggle between page scripts and `auth.js` (fixed by page-prefixed
names + single toggle ownership); (5) the Admin gate link being wiped by
`SR_SET_LANG` on every render (gate is now rendered dynamically on
`sr-lang-changed`); (6) design detail never filled the category row (`dCat`).

**Not verified locally (stated plainly):** visual rendering in a real
phone/desktop browser (jsdom checks DOM, not pixels); service-worker
install/offline behaviour in a real browser; the remote Cloudflare D1 after
the next deploy (migrations 0002+0003 and the learning seed are not applied
remotely yet). These need a browser + the deploy above.

## Blockers before a public deploy (exact)

1. **Owner creates 2 free accounts** (email + password only, no card):
   Cloudflare (dash.cloudflare.com) and GitHub. Not created yet — only the
   owner can create them. *(Done for the Phase 1 deploy; same accounts are reused.)*
2. **Cloudflare API token** for wrangler deploys (owner creates it in the
   Cloudflare dashboard; never commit it — use `wrangler login` or
   `CLOUDFLARE_API_TOKEN` env var locally, or a GitHub Actions secret).
3. **Real D1 database:** `wrangler d1 create sr-cnc-expert` → paste the real
   `database_id` into `wrangler.toml`. *(Done: `b39b1873-…`; remote has 0001 + 18 designs.)*
4. **Private GitHub repo:** push this repo to the owner's private repo.
5. **Deploy:** see [Next deploy](#next-deploy) above.
6. **Post-deploy smoke test** on the live URL: `/api/health`, library count 18,
   one DXF/STL download, BN/EN toggle, manifest — same checks as above.

No money is spent at any step above. Do not enable billing. If Cloudflare ever
asks for a card, stop and ask the owner.
