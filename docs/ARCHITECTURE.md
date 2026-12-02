# Architecture — SR CNC EXPERT public rebuild (Phase 1)

## Stack (all $0/month at this scale)

| Layer | Choice | Why |
|---|---|---|
| Hosting + static frontend | Cloudflare Pages | Free tier, global CDN, serves `public/` |
| API | Cloudflare Pages Functions (`functions/api/`) | Same deploy as Pages, TypeScript, D1 binding |
| Database | Cloudflare D1 (SQLite) | Free tier; 9 tables in `migrations/0001_init.sql` |
| Geometry | Parsed DXF polylines as JSON in D1 | No CAD server needed; exports generated on demand |
| Triangulation (STL) | `earcut` (MIT) | Small, maintained, runs in Workers |
| Fonts | Self-hosted woff2/TTF in `public/assets/fonts/` | No Google Fonts dependency at runtime |
| PWA | `manifest.webmanifest` + `sw.js` | App shell + previews cached; API never cached |

## Request flow

```
browser ──► Pages static (public/*) ──► /api/* ──► Pages Function ──► D1 (env.DB)
                                          │                 │
                                          │                 └─ geometry_json ──► toDxf / toSvg / toStl
                                          └─ /previews/*.svg (static, generated at seed time)
```

## What Phase 1 contains

- Public library (`/`) + design detail (`/design?id=…`), Bengali-first with English toggle.
- Real exports from stored geometry: DXF (R12, round-trippable), SVG, STL
  (extruded closed outlines — labelled honestly, never a carved relief).
- 2.5D/3D tabs show the SAME 2D geometry with an illustrative effect and a
  written disclaimer. Nothing is presented as a 3D model that it is not.
- D1 schema for all 9 tables (users, sessions, designs, knowledge,
  learned_designs, teaching_materials, projects, upload_requests, activity).
  Auth tables are schema-only: no login code, no password hashing, no PIN.
- Upload validation rules as code stubs (`src/lib/validation.ts`) — no endpoint.
- Best-effort per-IP rate limiting on exports (`src/lib/rate-limit.ts`).

## What Phase 1 deliberately does NOT contain

- Auth / login / Admin PIN / sessions (Phase 2).
- Learning system, knowledge approval, teaching materials UI (later phase).
- Admin panel, uploads, backup/restore (later phases).
- Offline rules beyond view-only caching (later phase).
- Any secret, token, password or PIN anywhere in the repo.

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
   across Workers isolates. Production needs Cloudflare Rate Limiting rules.
5. **Local D1 ≠ remote D1.** Local seeding/verification used wrangler's local
   SQLite. Remote D1 must be created and seeded after the owner sets up the
   Cloudflare account (see README blockers).

## File map

```
wrangler.toml            Pages + D1 binding (database_id is a PLACEHOLDER)
package.json             scripts: dev, db:migrate:local, db:seed:local, typecheck, test:smoke
migrations/0001_init.sql D1 schema (9 tables)
seed/                    designs.json, geometry/*.json, seed.sql, seed-chunked.sql,
                         seed-report.json/.md  (raw DXFs NOT in repo)
scripts/                 seed_parse.py (ezdxf → geometry + SVG + SQL), dom-smoke-test.mjs
src/lib/                 geometry.ts (DXF/SVG/STL), validation.ts (stubs), rate-limit.ts, env.ts
functions/api/           health, designs (list), designs/[id], designs/[id]/export, categories
public/                  index.html, design.html, css/, js/ (i18n + app + design),
                         manifest.webmanifest, sw.js,
                         assets/brand (logo/banner/icons), assets/fonts (self-hosted),
                         previews/*.svg (generated) + *.png (owner renders)
```
