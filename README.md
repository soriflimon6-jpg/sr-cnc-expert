# SR CNC EXPERT — Public Rebuild (Phase 1 Scaffold)

**Owner:** SR Limon Sharif · **Status:** Phase 1 scaffold — local only, NOT deployed.
**Stack:** Cloudflare Pages + Workers + D1, TypeScript, $0/month at this scale.
**Source spec:** the Master Blueprint (`~/workspace/your_files/SR_CNC_EXPERT_Master_Blueprint.md`)
and the current Muse app (slug `sr-cnc-expert`), which cannot be made public
(platform rule: only static artifacts can be published).

Phase 1 is the **public library + real CAD export**: 18 real designs parsed from
the owner's DXF files, a Bengali-first library page, a design detail view
(2D real, 2.5D/3D honestly labelled as illustrative), and DXF/SVG/STL export
endpoints that generate real files from stored geometry. See
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`seed/seed-report.md`](seed/seed-report.md).

> **Units are UNKNOWN.** Every source DXF is unitless (`$INSUNITS = 0`). The app
> shows bounds as bare numbers with an "একক অজানা / units unknown" badge and
> never assumes mm or inch. Do not run a file on a CNC machine until the owner
> confirms the unit for that file.

## Quick start (local)

```bash
npm install
npm run db:migrate:local   # apply migrations/0001_init.sql to local D1
npm run db:seed:local      # seed the 18 designs (uses seed/seed-chunked.sql)
npm run dev                # wrangler pages dev → http://localhost:8788
```

Other commands:

```bash
npm run typecheck          # tsc --noEmit
npm run test:smoke         # headless DOM smoke test (needs `npm run dev` running)
```

Requirements: Node 18+ (tested on Node v24.22.1, npm 10.9.4), Python 3 + `ezdxf`
only if you re-run the seed parser (see below).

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

## D1 schema

`migrations/0001_init.sql` creates 9 tables mirroring the current app:

| Table | Purpose in Phase 1 |
|---|---|
| `users`, `sessions` | **Schema only** — no login code, no password hashing, no PIN yet |
| `designs` | Seeded: 18 public designs with `geometry_json`, `bounds_json`, `entity_counts_json`, `source_sha256` |
| `knowledge`, `learned_designs`, `teaching_materials` | Schema only — learning system is a later phase |
| `projects`, `upload_requests`, `activity` | Schema only — projects/uploads are later phases |

## API (Pages Functions, `functions/api/`)

| Endpoint | What it does |
|---|---|
| `GET /api/health` | `{status, phase, db}` + D1 connectivity check |
| `GET /api/designs` | Public designs, `?category=` filter; no geometry payload |
| `GET /api/categories` | 7 categories with public counts |
| `GET /api/designs/:id` | One design incl. full stored geometry |
| `GET /api/designs/:id/export?format=dxf\|svg\|stl&thickness=18` | **Real file** generated from stored geometry; `Content-Disposition: attachment`. STL extrudes closed outlines at `thickness` (1–100, default 18) and reports `x-sr-cnc-extruded-contours`, `x-sr-cnc-skipped-open-contours`, `x-sr-cnc-triangles`, `x-sr-cnc-units: unknown`. Rate limit: 30 exports/min/IP (best-effort, in-memory). |

DXF export is AutoCAD R12 (`AC1009`, `$INSUNITS 0`) and round-trips through
ezdxf. SVG export is a standalone document from the same geometry. STL is an
**extrusion of the 2D outline, not a carved relief** — the UI and the STL
header say so.

## What Phase 1 covers

- Public library page (`/`) — 18 designs, 7 category filters, search, Bengali-first UI with a working English toggle (`public/js/i18n.js`).
- Design detail (`/design?id=…`) — real SVG preview, original render PNG, bounds/entity info, source file + hash, DXF/SVG/STL downloads, 2D / 2.5D / 3D tabs (2.5D/3D are the same geometry with an illustrative effect + written disclaimer).
- Brand: Deep Navy `#111B2B`, Graphite `#252B32`, Champagne Gold `#C5A15B`, Walnut `#704B32`, Warm Ivory `#F4F1E9`; Hind Siliguri (body/UI) + Montserrat (brand) + Inter (numbers/UI) + Sabbir Ashalota 2 (headings) — all self-hosted; owner-approved gold/silver banner + logo in `public/assets/brand/`.
- PWA: `manifest.webmanifest` + `sw.js` (app shell + previews cached for offline viewing; API never cached; offline is view-only — no download/upload/sharing).
- Security posture: no secrets anywhere; no default Admin password/PIN; upload validation rules as code stubs only (`src/lib/validation.ts`); rate-limit hooks on exports.

## Intentionally NOT built yet (later phases)

- Auth: login, sessions, password setup, Admin PIN, Admin recognition.
- Learning system: teaching materials, candidate/approved knowledge, learned designs, learning feed.
- Admin panel, publish/privacy review queue, user management.
- Uploads (Admin-only; customer personal DXF/SVG/STL storage), backup/restore.
- Offline rules beyond view-only caching; image recovery; dimension-based generation; validation/repair.
- Any deploy, account, billing, or public URL.

## Local verification (actually run 2026-12-02, Node v24.22.1, wrangler 4.170.0)

Commands: `npm run db:migrate:local`, `npm run db:seed:local`,
`npm run dev` (port 8788), `curl` checks, `scripts/dom-smoke-test.mjs`
(jsdom, needs dev server running), `npx tsc --noEmit`.

| Check | Command / evidence | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | **PASS** (exit 0) |
| Migration | `npm run db:migrate:local` | **PASS** — 21 commands, `0001_init.sql ✅` |
| Seed | `npm run db:seed:local` (chunked) | **PASS** — 18 rows, 2,215,212 geometry bytes (exact match to source parse). Note: plain `seed.sql` fails with `SQLITE_TOOBIG`; chunked file is required (see above) |
| Health | `GET /api/health` | **PASS** — `{"status":"ok","phase":1,"db":"ok"}` |
| Library lists 18 | `GET /api/designs` | **PASS** — count 18, all slugs present |
| Categories | `GET /api/categories` | **PASS** — 7 (khat 8, wordoff 3, almari 2, kabinet 2, dressing 1, karniss 1, showcase 1) |
| Detail renders real SVG | `GET /api/designs/khat889` + DOM test | **PASS** — 1522 polylines (306 closed / 1216 open), bounds `[5540.49, -2382.21, 9009.48, -1492.21]`; jsdom renders the preview `<img src="/previews/khat889.svg">` |
| DXF export real | `GET …/export?format=dxf` → ezdxf re-open | **PASS** — 476,650 B; re-opens as AC1009, 1522 POLYLINEs, bounds match exactly, `$INSUNITS 0` |
| SVG export real | `GET …/export?format=svg` → XML parse | **PASS** — 317,510 B, valid XML, 1522 shape elements |
| STL export real | `GET …/export?format=stl&thickness=18` → facet count | **PASS** — 1,371,142 B, 8,524 facets, vertex z ∈ {0, 18}; headers report 306 extruded / 1216 skipped-open contours |
| Error paths | `format=pdf` → 400; unknown id → 404 | **PASS** |
| Rate limit | 31 rapid exports (same IP/minute) | **PASS** — 30 allowed, 6 × 429 (25 in the batch + 5 earlier in the same window) |
| BN/EN toggle | jsdom: click toggle, read h1/count | **PASS** — `ডিজাইন লাইব্রেরি` → `Design Library`, `১৮টি ডিজাইন` → `18 designs` |
| Search | jsdom: search `খাট` | **PASS** — 8 cards |
| 2.5D tab | jsdom: click tab | **PASS** — illustrative class applied + honest disclaimer shown |
| PWA manifest | `GET /manifest.webmanifest` | **PASS** — 200, valid JSON, icons 192/512/maskable + SVG |
| Static pages | `GET /`, `/design?id=…`, previews, fonts, sw.js | **PASS** — 200 (note: `/design.html?id=…` 308-redirects to clean `/design?id=…`; links use the clean URL) |

**Not verified locally (stated plainly):** visual rendering in a real phone/desktop
browser (no live browser in this environment — jsdom checks DOM, not pixels);
service-worker install/offline behaviour in a real browser; remote Cloudflare
D1 (no account yet). These need a browser + the deploy blockers below.

## Blockers before a public deploy (exact)

1. **Owner creates 2 free accounts** (email + password only, no card):
   Cloudflare (dash.cloudflare.com) and GitHub. Not created yet — only the
   owner can create them.
2. **Cloudflare API token** for wrangler deploys (owner creates it in the
   Cloudflare dashboard; never commit it — use `wrangler login` or
   `CLOUDFLARE_API_TOKEN` env var locally, or a GitHub Actions secret).
3. **Real D1 database:** `wrangler d1 create sr-cnc-expert` → paste the real
   `database_id` into `wrangler.toml` (currently the placeholder
   `00000000-0000-0000-0000-000000000000`), then
   `wrangler d1 migrations apply sr-cnc-expert --remote` and
   `wrangler d1 execute sr-cnc-expert --remote --file=seed/seed-chunked.sql`.
4. **Private GitHub repo:** `git init` here, push to the owner's new private
   repo. (This scaffold has no `.git` yet — `git` was not initialized so no
   remote/credential is implied.)
5. **Deploy:** `wrangler pages deploy public` (or connect the repo in the
   Cloudflare dashboard for auto-deploys). Public URL will be
   `https://sr-cnc-expert.pages.dev` (name may vary).
6. **Post-deploy smoke test** on the live URL: `/api/health`, library count 18,
   one DXF/STL download, BN/EN toggle, manifest — same checks as above.

No money is spent at any step above. Do not enable billing. If Cloudflare ever
asks for a card, stop and ask the owner.
