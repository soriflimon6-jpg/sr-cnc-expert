# SR CNC EXPERT — Audit Report (Phase 1: Audit)

- **Owner:** SR Limon Sharif
- **Artifact audited:** Muse fullstack web artifact, slug `sr-cnc-expert` (TypeScript, server actions, built-in database)
- **Audit date:** 2026-12-02 (07:12 UTC / 13:12 Asia/Dhaka)
- **Auditor:** Audit subagent (read-only)
- **Method:** Read `~/MEMORY.md` (full), the 25-section Master Blueprint, `~/docs/artifacts.md`; attempted read-only `artifact.list_actions` / `artifact.invoke_action` calls; read-only filesystem inventory (`ls`, `stat`, `md5sum`, `file`, header inspection). No edits, restores, deletes, deploys, accounts, or spending. The live Muse artifact was not touched except for the single failed action-listing attempt described in §0.

---

## 0. Audit limitation — live data reads FAILED in this audit

The task required live read-only action calls (`listDesigns`, `listKnowledge`, `listLearnedDesigns`, `listTeachingMaterials`, `listProjects`). **They could not be performed by this subagent:**

- `artifact.list_actions` is **not in this subagent's advertised tool list**. One attempt returned: `Unknown tool 'artifact.list_actions': no exact match exists in this agent's advertised tool list.` (non-retryable; not repeated.)
- The only `artifact.*` functions available here were `artifact.restore`, `artifact.share`, `artifact.unshare` — none of them is a read action, and using them would violate the read-only task (restore changes state; share publishes). None was called.
- `/opt/hatch/bin/builtin-artifacts` was inspected and is unrelated (it writes built-in tutorial artifacts only, and is a write operation).

**Consequence:** no live counts were obtained in this audit. All live-app counts in §3 below are sourced from `~/MEMORY.md` (prior sessions' recorded live verifications) and are labelled as such — they are **not** re-verified by this audit. The parent agent should re-run the five read actions from an agent that has `artifact.list_actions` / `artifact.invoke_action` (or the live browser) before the rebuild seeds data, and update §3 with fresh numbers.

### Addendum — live reads verified by the coordinator (2026-12-02 07:13 UTC / 13:13 Asia/Dhaka)

The coordinator (which has `artifact.list_actions` / `artifact.invoke_action`) ran all five read-only actions live. Results, anonymous caller (no token):

- `listDesigns` → **18 public designs** (LEARNSMALL1 is private and hidden, confirming v9.1): Almari 2 (ALMARI97, ALMARI150), Dressing 1, Kabinet 2, Karniss 1, Khat 8, Showcase 1, Wardrobe 3. Each carries width/height values and polyline counts (e.g. KHAT_775: 3690×4081, 1485 polylines + 17 circles; KHAT207: 1805×702, 601 polylines); units unitless in all files.
- `listKnowledge` → **25 records, all `approved`**: 18 `catalog_design` (one per design, with real bounds/ratios) + 7 `catalog_ratio` (one per category: Almari 0.91:1, Dressing 0.65:1, Kabinet 1.1:1, Karniss 1.03:1, Khat 1.69:1, Showcase 0.98:1, Wardrobe 1.47:1).
- `listLearnedDesigns` → **[]** (anonymous view: no learned designs published; consistent with the v9 sandbox test row having been deleted).
- `listTeachingMaterials` → **9 items, all `status: pending`** (titles now on record: DIY Pete cabinet basics; SawStop/MT Trim basic cabinet Pt 1; MT Copeland step-by-step; A House in the Hills scratch cabinets; SUK TV CNC bed; IDC Woodcraft two-sided CNC; This Old House handheld CNC stool; Instructables flat-pack; Bengali wardrobe guide). Nothing learned from tutorials yet.
- `listProjects` → **[]** (no customer projects).

These live numbers match the MEMORY.md-sourced figures in §3 exactly, so §3 stands as verified. No write action was called.

---

## (a) Is the frontend/backend source accessible?

**No.** There is no documented way to read, download, or export the source code of a Muse artifact.

The governing rule in `~/docs/artifacts.md` (Sharing & Publishing):

> "Only static artifacts can be published. Interactive apps cannot be made public."

And on where an artifact and its data live:

> "An artifact and its data live on your computer, in the user's own Muse environment: an interactive app keeps its records in its own database there, persisting across restarts and updates. Nothing is hosted anywhere else until the user publishes, and publishing serves only a static snapshot (see Sharing & Publishing), so an app's stored data never leaves."

Findings:

- `sr-cnc-expert` is an **interactive app** (server actions + database), so the publish rule above blocks any public link for it as-is. Sharing it would only ever serve a static snapshot, and an interactive app's stored data never leaves through publishing.
- No tool, CLI, or docs page available to this audit exposes the artifact's TypeScript source, its server-action implementations, its database schema, or a source-code download/export. A grep of `~/docs/artifacts.md` and `~/docs/files-and-library.md` found no source-export path.
- The only source-like material recoverable locally is in `~/workspace/brand/` (4 Python build scripts for logos/banners, 29,960 bytes total) — those generate brand images; they are **not** the app's source code.
- **Conclusion for the rebuild:** the app must be **re-implemented from scratch** (from the blueprint + the behaviour recorded in MEMORY.md). No code is carried over.

---

## (b) Can the DB and uploaded files be exported?

### What IS exportable (in principle, via read actions — not verified in this audit)

When an agent with `artifact.invoke_action` access runs the read-only actions, the following data can be read out and re-seeded into the rebuild:

| Read action | What it returns (per MEMORY.md) | Re-seedable? |
|---|---|---|
| `listDesigns` | Design library (18 public designs + metadata) | Yes — names, categories, bounds, ratios |
| `listKnowledge` | Knowledge/skill records (candidate + approved) | Yes — text records with provenance |
| `listLearnedDesigns` | Learned-design records (18 per-design + 7 category-ratio records) | Yes — and re-derivable from the DXFs |
| `listTeachingMaterials` | Teaching library (9 starter tutorials + skill notes + status) | Yes — titles, links, statuses |
| `listProjects` | User projects / uploaded files | Partially — metadata yes; uploaded file blobs only if downloadable through the app while authorised |
| `getDesignGeometry` (read action, referenced in MEMORY.md v9.1) | Per-design geometry (blocked for private designs without Admin auth) | Yes, with Admin auth, per design |

Design files themselves are downloadable from the app as DXF/SVG/STL per design (MEMORY.md records this as working). The 18 source DXFs also exist locally in the workspace (§5), which is the more reliable re-seed path.

### What is NOT exportable

- **Frontend/backend source code** — no export path exists (see §(a)).
- **Live database dump** — no dump/export action is documented or available; the database lives inside the Muse environment and cannot be copied out as a file. Data leaves only record-by-record through the read actions above.
- **User passwords / PIN hashes** — not readable through any read action. MEMORY.md records the Admin account (`soriflimon6@gmail.com` / `srlimonsharif`) has **no password set at all** (`hasPassword=false`, `password_hash` empty as of 2026-12-02 11:41) and the Admin PIN hash lives server-side in the sandbox; it cannot and must not be extracted. There is no password to migrate.
- **Live user sessions / tokens** — per-device session tokens (`user_sessions` table) are server-side, non-transferable, and expire with the old system. Users must log in again on the rebuild.
- **Uploaded user files that exist only in the live DB** — any customer/Admin upload that was never saved to `~/workspace` cannot be retrieved except through the app's own authorised download endpoints, one file at a time.
- **Published/privacy state, learning-feed entries, Admin settings** (e.g. Admin Gmail/username changes, added Admin Gmails) — live-DB-only state; re-created manually on the rebuild.

---

## (c) What data exists now

> Counts below are from `~/MEMORY.md` (prior sessions' live sandbox verifications), **not** re-verified in this audit — see §0. Treat them as the best available record, to be confirmed by fresh read actions before seeding.

### Designs — 18 unique designs, 7 categories

Source files verified on disk in this audit: **19 DXF files, 18 unique** (see §5). The live library holds the same 18 designs (MEMORY.md v8.8/v9.1: guest/user `listDesigns` = 18; LEARNSMALL1 is private and not counted in the public 18).

| Category | Designs (filenames, `CNC_EXPERT_` prefix) | Count |
|---|---|---|
| ALMARI (wardrobe) | ALMARI150, ALMARI97 | 2 |
| DRESSING (dressing table) | DRESSING43 | 1 |
| KABINET (cabinet) | KABINET61, KABINET80 | 2 |
| KARNISS (cornice) | KARNISS38 | 1 |
| KHAT (bed) | KHAT207, KHAT826, KHAT847, KHAT889, KHAT953, KHAT_775, KHAT_776, KHAT_948 | 8 |
| SHOWCASE | SHOWCASE | 1 |
| WORDOFF (wardrobe/office) | WORDOFF139, WORDOFF73, WORDOFF_165 | 3 |
| **Total unique** | | **18** |

Plus **LEARNSMALL1** — a 19th, software-generated small showcase (36×38 units, 7 real contours, DXF/SVG/STL downloadable, sources SHOWCASE + KABINET80, labelled "শেখা ধাঁচে বানানো নতুন ডিজাইন"), currently **private** (MEMORY.md v9/v9.1). It is not in the public 18.

### Learning / knowledge (per MEMORY.md)

- **18 per-design learned records + 7 category-ratio records**, all approved, with real bounds/ratios (units honestly unknown) — v9.
- **9 starter teaching materials** in the Admin-only teaching library, with skill notes and pending/tried/learned status — v8.8 and the 04:03 correction note. **Titles were not recorded in MEMORY.md and were not re-read in this audit** (live read failed); re-read `listTeachingMaterials` before seeding.
- **Learning feed** writing to the Admin dashboard (what was learned, who uploaded, what was made) — v9. Feed entries themselves were never read back live (needs Admin token); contents unknown to this audit.
- **Auto-learning on any upload** (Admin or user): measurements/proportions saved permanently, no manual step — v9.

### Projects / users (per MEMORY.md)

- **Admin account:** Gmail `soriflimon6@gmail.com`, username `srlimonsharif`. **No password set** (`hasPassword=false`) as of 2026-12-02 11:41 — first-time password setup (Gmail/username + Admin PIN + new password) was delivered v8.5 but its correct-PIN happy path was never verified live. Admin is recognised server-side by Gmail/username; PIN is a separate lock.
- **Other user accounts:** count unknown — no `listUsers`-type read was recorded in MEMORY.md and no live read was possible in this audit. **Not recoverable** (see §(e)).
- **Projects:** "My Projects" includes a user's own uploaded files (v8.8). No project count was recorded in MEMORY.md; unknown to this audit.
- **Contact card:** Gmail `soriflimon6@gmail.com`, phone `01707067061`, with WhatsApp-message, direct-call and email buttons (v8.3).

### What the live reads would still need to confirm

`listDesigns`, `listKnowledge`, `listLearnedDesigns`, `listTeachingMaterials`, `listProjects` (args `{}` each), plus per-design `getDesignGeometry` for LEARNSMALL1 — from an agent with artifact action access.

---

## (d) Real vs demonstration / incomplete

Judged strictly against MEMORY.md and this audit's file inspection. "Real" means MEMORY.md records a live sandbox verification; "code-reviewed only" / "not verified live" are called out, not upgraded.

### REAL — implemented and verified live in sandbox (per MEMORY.md)

- **Design library:** 18 designs browsable as a grid; per-design detail with 2D/2.5D/3D views; DXF/SVG/STL download per design; category filter across 7 categories (Almari → 2 verified).
- **Home dashboard (v8.8):** banner + exactly 5 big buttons (সব ডিজাইন ১৮, আপলোড, ক্যাটাগরি ৭, আমার প্রজেক্ট, নতুন ডিজাইন বানান); no design previews on entry. Guest home verified live.
- **Auth & Admin recognition (v8.3–v8.6):** sign up / sign in; Admin recognised by Gmail/username with 👑 badge, Admin entrance and dashboard; other accounts are Users only and cannot open the Admin panel even knowing the PIN (server rejects; verified live, including fake-token and no-token rejection). Admin panel shows which account is Admin and lets Admin view/change Gmail/username and add/remove another Gmail as Admin. Forgiving forms: `soriflimon6@gmail` without `.com` normalises; `@` in username and duplicate-Gmail sign-up give clear Bengali messages.
- **Persistent login (v8.7):** per-device sessions (`user_sessions` table), token in localStorage, no expiry, logout kills only that device's session, legacy tokens still accepted, network-failure retry without wiping login. Verified live in sandbox (two tokens, old token still valid, fake token rejected).
- **Learning system (v9):** 18 per-design + 7 category-ratio learned records; auto-learning on upload; learning feed to Admin dashboard; new-design form shows learned ratios as reference; candidate → learned → approved knowledge flow with per-skill progress; "সফটওয়্যার যা প্র্যাকটিস করছে" per-skill try progress. Verified live in sandbox (idempotent `learnFromCatalog`, geometry checks, anonymous blocked, fake admin token rejected).
- **Publish / privacy flow (v9.1):** software-made designs default private; Admin "প্রকাশ ও প্রাইভেসি" review queue (⏳ পাবলিশের অপেক্ষায়) with publish button; private badge + publish button on the learned screen. Verified live: no-token and fake-admin-token `listDesigns` = 18 (no leak); `getDesignGeometry(LEARNSMALL1)` blocked as private; `setDesignVisibility` with fake token rejected.
- **Upload & offline rules (03:49 instruction, delivered 03:53):** header online/offline indicator + offline banner; all uploads/downloads blocked offline; offline = view photos/designs only; uploads Admin-only (recovery photo, learning material, backup restore, project create/delete, validation save, knowledge controls); customers may upload only complete design files (DXF/SVG/STL) as personal storage — photos rejected with a Bengali explanation; "আপলোডের অনুমতির অনুরোধ" form with Admin approve/reject. **Caveat (MEMORY.md): offline gating was verified in code, not in a real offline browser session.**
- **Teaching library (04:03 correction):** user-facing tutorial screen removed; Admin-only "সফটওয়্যারকে শেখানো" screen — Admin pastes a video/guide link + writes the skill; it saves as candidate knowledge; marking "শেখা হয়েছে" files it into the permanent approved skill library. 9 starter tutorials seeded. Verified live: create → candidate → learned → approved.
- **PWA:** installable on the phone via "Add to Home Screen" (no Play Store); service-worker cache v11 (v8.7).
- **Brand:** KHAN-style final logo + banner confirmed by Limon (2026-12-02 03:30, his own copies are the final ones); gold = software/founder names, silver = all other text; founder portrait only in banner + About.
- **New-design generation (limited, real):** LEARNSMALL1 was genuinely generated from learned ratios (36×38, 7 real contours, downloadable DXF/SVG/STL). Measurement / photo / learned-style paths exist in the new-design form.

### REAL but with honest limits — implemented, verification incomplete

- **First-time password setup (v8.5):** rejection paths verified live (wrong PIN, unknown identifier, existing password); **correct-PIN happy path never verified live** (only Limon knows the PIN). Admin account still has no password set.
- **Persistent login on a real phone (v8.7):** sandbox-verified only; the real open/close cycle in his phone's webview was never verified — Limon to confirm.
- **Logged-in dashboard, Admin/User upload split, 2 Admin learning buttons (v8.8):** code-reviewed only (isAdmin-gated, role rules); not visually verified (sandbox offline, login disabled).
- **Learning-feed read-back and signed-in Learned/Admin screens (v9):** not verified live (needs Admin token).
- **Publish happy path (v9.1):** not verified live (needs the real PIN).
- **First-bind / unlock / add-Admin-Gmail paths (v8.3):** not verified live (sandbox holds his real PIN hash).
- **Backup & restore:** present as an Admin option (upload chooser includes backup restore; blueprint §9/§15 require export/import/restore). **No end-to-end backup→restore test is recorded in MEMORY.md.** Treat as unverified, not as proven.
- **UI blueprint page:** still shows the older pre-KHAN banner inside; not yet restyled to the approved KHAN logo/banner (MEMORY.md, 03:30 note).

### NOT IMPLEMENTED — blueprint features with no working implementation

- **Automatic CAD tracing from photos** (blueprint §6–§7: photo → extracted 2D/2.5D/3D CAD). **Not implemented.** No record in MEMORY.md of any photo-to-geometry code.
- **Reference image recovery / enhancement** (blueprint §6: denoise, deblur, upscale, edge work, uncertain-region marking, customer approval screen before CAD generation). **Not implemented.** The app has photo *upload* (Admin recovery-photo upload; a photo path in the new-design form) but no enhancement, extraction, or approval workflow is recorded as built.
- **Automatic video analysis** (blueprint §5/§8: frame/speech/text extraction from tutorials). **Not implemented.** Stated honestly on the teaching screen itself: "automatic video analysis is Not Yet Available — the skill description Admin writes is the basis of what the software learns for now."
- **STEP export and G-code export** (blueprint §14). **Not implemented.** Export is DXF/SVG/STL only. (OBJ is listed in the blueprint as a priority format but no OBJ download is recorded in MEMORY.md — treat as not verified / not present.)
- **"Learning" as model training:** the software does not train any ML model. What exists and is real is *structured* learning: permanent records of measurements, proportions, ratios, and Admin-written skill descriptions, reused as reference. Any rebuild messaging must not overclaim this.
- **Image-similarity search / exact-retrieval-by-image** (blueprint §9): not recorded as implemented; retrieval is by name/category/dimensions/tags.
- **Automatic geometry validation & repair** (blueprint §13) as a general pipeline: validation status is shown per design/export and LEARNSMALL1's geometry was validated, but a general "validate → auto-repair (≤3 attempts) → re-validate → Needs Review" loop is **not recorded as implemented** in MEMORY.md. Treat as partial/unverified, not complete.
- **3D generation from photos / generative 3D:** not implemented. (3D *preview* of existing designs is real.)

### Precision note on "learning"

MEMORY.md is explicit (04:03 correction): tutorial videos are **not** for users to watch and learn cabinet-making — the **software** learns, and the learning option is Admin-only. The implemented mechanism is Admin-written skill descriptions + stored measurements/ratios, not video understanding.

---

## (e) What is recoverable for the rebuild

### Recoverable — files on disk (verified in this audit, §5)

- **Master Blueprint** — 25 sections, full build instruction (MD + PDF).
- **18 unique DXF designs** (+ 1 exact duplicate) — R12 ASCII (`AC1009`, CRLF), POLYLINE+VERTEX geometry; re-seedable as the design library. **Units unknown** (`$INSUNITS` absent in all 19 files; header `$EXTMIN`/`$EXTMAX` present but scales vary wildly, e.g. SHOWCASE ≈ 4.8–8.8 units vs ALMARI150 ≈ 4313 / −3240 — consistent with the blueprint's warning not to assume millimetres).
- **19 PNG previews** (960×960) — one per DXF file including the duplicate.
- **Brand kit** — final approved KHAN-style logo + banner direction, logos, app icon, portrait, `BRAND_GUIDE.md`, plus the 4 Python brand build scripts.
- **Bengali fonts** — 6 user-sent font families (16 Unicode TTFs extracted) + original ZIPs + 6 system brand fonts + specimen comparison image. No font chosen yet; brand spec says decorative Bengali fonts are heading/banner only, Hind Siliguri for body/UI.
- **Source package + catalog** — original `CNC_Expert_Files_for_ChatGPT.zip` (39.7 MB) and `CNC_Expert_Furniture_Catalog.pdf` (9.6 MB).
- **Founder portrait** — professional portrait (large crop) + black-blazer WebP in the brand kit.
- **Publish brief** — `publish-question-for-chatgpt.md` (the question sent to ChatGPT) and the recorded research verdict (Cloudflare Pages + Workers + D1, $0, GitHub repo).

### Recoverable — data re-seedable from the live app (needs fresh read actions, §0)

- 18 design records (names, categories, bounds, ratios) — re-derivable from the DXFs even without the live reads.
- 18 learned-design + 7 category-ratio records — re-derivable from the DXFs via the same bounds/ratio logic.
- 9 teaching materials (titles/links/statuses) — needs `listTeachingMaterials`; titles unknown to this audit.
- LEARNSMALL1 — re-generatable from SHOWCASE + KABINET80 ratios, but its exact 7 contours live only in the live DB; capture via `getDesignGeometry` with Admin auth before the old app is abandoned, or regenerate and re-validate.
- Knowledge/skill records — needs `listKnowledge`.
- Projects — needs `listProjects`; uploaded file blobs only via authorised per-file download.

### NOT recoverable — must be re-created on the new system

- **Live user accounts and sessions** — no user list/count is recorded; accounts do not carry over. Users re-register.
- **Admin PIN and its hash** — cannot be exported; Limon re-creates the Admin account and sets a new PIN on the new app (the current Admin account has no password set in any case).
- **Admin settings** — Admin Gmail/username bindings, added Admin Gmails, publish/privacy states, learning-feed entries, candidate knowledge added after the seed.
- **Any user-uploaded files / projects that exist only in the live DB** and were never saved to `~/workspace`.
- **The app's source code, server-action implementations, DB schema, validation/repair logic, session system** — re-implement from the blueprint + MEMORY.md behaviour records.
- **Live verification state** — the sandbox live checks recorded in MEMORY.md do not transfer; the rebuild needs its own test pass (the Master's 18-test list).

### Rebuild blockers (unchanged from MEMORY.md)

- Deployment still blocked on **2 free accounts Limon must create himself**: Cloudflare + GitHub (email + password only, no card). No deploy, no accounts, no money spent in this audit.
- Limon must still complete **first-time password setup with his PIN** on the current app if the live reads need Admin auth (publish happy path, learning-feed read-back, LEARNSMALL1 geometry).

---

## Rebuild inputs inventory

Sizes measured 2026-12-02 by `stat`/`du -cb`/`md5sum` (bytes). Paths are under `~/workspace/` unless noted.

| # | Input | Path | Count / format | Size (bytes) |
|---|---|---|---|---|
| 1 | Master Blueprint (source) | `goals/sr-cnc-expert-software-build/files/SR_CNC_EXPERT_Master_Blueprint.md` (symlinked as `your_files/SR_CNC_EXPERT_Master_Blueprint.md`) | 1 × Markdown, 25 sections | 31,041 |
| 2 | Master Blueprint (PDF) | `goals/sr-cnc-expert-software-build/files/SR_CNC_EXPERT_Master_Blueprint.pdf` | 1 × PDF | 68,779 |
| 3 | DXF designs | `user/files/CNC_EXPERT_*.dxf` | 19 files, **18 unique** (see note) | 115,489,810 total; **110,056,506 unique** |
| 4 | Design previews | `cnc-previews/` | 19 × PNG, 960×960 | 4,723,663 |
| 5 | Brand kit (output) | `brand/output/` | 22 files: 4 banners JPG, 8 logos PNG, 4 logos SVG, app icon PNG+SVG, favicon, portrait WebP, `BRAND_GUIDE.md` | 2,561,223 |
| 6 | Brand build scripts | `brand/build_brand.py`, `build_brand_v2.py`, `build_emblem.py`, `build_logos_4.py` | 4 × Python | 29,960 |
| 7 | Bengali fonts (extracted Unicode) | `brand/fonts-user/` | 16 × TTF, 8 families (SRF Chuadanga, Sabbir Ashalota 1/2/3, Alinur Sangbadpatra, Bhasa 52, Sweet Arkopravo, Chhatrish July; Regular + Italic each) | 4,586,424 |
| 8 | Bengali fonts (original ZIPs) | `user/files/*.zip` (6 font ZIPs) | 6 × ZIP (ANSI V1/V2 + Unicode inside) | 6,818,333 |
| 9 | Brand system fonts | `brand/fonts/` | 6 × TTF: Hind Siliguri Regular/Bold, Montserrat Bold, Inter Medium, Cormorant Garamond Bold, Playfair Display Bold | 3,655,508 |
| 10 | Font specimen | `your_files/bengali-font-samples.jpg` | 1 × JPG (all 8 fonts + Hind Siliguri) | 362,768 |
| 11 | Founder portrait (large) | `goals/sr-cnc-expert-software-build/files/limon-professional-portrait-large.jpg` | 1 × JPG | 445,963 |
| 12 | Original source package | `goals/sr-cnc-expert-software-build/files/CNC_Expert_Files_for_ChatGPT.zip` | 1 × ZIP | 39,665,022 |
| 13 | Furniture catalog | `goals/sr-cnc-expert-software-build/files/CNC_Expert_Furniture_Catalog.pdf` | 1 × PDF | 9,558,029 |
| 14 | Brand kit (ZIP) | `goals/sr-cnc-expert-software-build/files/SR_CNC_EXPERT_Brand_Kit.zip` | 1 × ZIP | 736,128 |
| 15 | Publish question brief | `your_files/publish-question-for-chatgpt.md` | 1 × Markdown | 2,129 |
| 16 | Final approved logo/banner (Limon's copies) | `your_files/media-generation-sr-cnc-expert-logo-gold-silver-*.webp`, `media-generation-banner-gold-silver-name-restored-*.webp` + related banner/logo variants in `your_files/` | WebP images (final = gold-silver logo + gold-silver banner; see MEMORY.md 2026-12-02 03:30) | — (individual files 420–580 KB) |

**DXF duplicate note (verified by md5 in this audit):** `CNC_EXPERT_WORDOFF_165.dxf` and `CNC_EXPERT_WORDOFF_165__1.dxf` share md5 `496ad5d5cde74e2d915603b7bcfdf732` (5,433,304 bytes each) — one exact duplicate, hence 18 unique designs. All other 17 md5s are distinct.

**DXF format note (verified in this audit):** `file` reports all sampled DXFs as "AutoCAD Drawing Exchange Format, R11/R12"; header `$ACADVER` = `AC1009` (R12), CRLF line endings, POLYLINE+VERTEX geometry (sample: SHOWCASE = 679 POLYLINEs / 3,748 VERTEXes; KHAT_776 = 388 POLYLINEs / 1,552 VERTEXes; ALMARI97 = 210 POLYLINEs / 2,014 VERTEXes). `$INSUNITS` is absent from **all 19 files** (grep count 0 each) — units are unknown and must be confirmed per file before measurement reuse, exactly as MEMORY.md warns. `$EXTMIN`/`$EXTMAX` headers exist but with inconsistent scales across files (see §(e)).

**Total local rebuild inputs (rows 3–14, unique DXFs): ≈ 197 MB** (dominated by the 110 MB unique DXFs + 39.7 MB source ZIP + 9.6 MB catalog). Note the source ZIP (row 12) largely duplicates rows 3–4; it is kept as the original owner-supplied package.

---

## Sources used

1. `~/MEMORY.md` (full, 46 lines) — all live-app behaviour, counts, and verification claims.
2. `~/workspace/your_files/SR_CNC_EXPERT_Master_Blueprint.md` — 25-section blueprint (ChatGPT shared chat, title "সফটওয়্যার আইডিয়া প্রদান").
3. `~/docs/artifacts.md` — publish rule quoted verbatim in §(a).
4. Filesystem inventory, 2026-12-02 (commands listed in §5 notes above; `ls`, `stat`, `du`, `md5sum`, `file`, header grep).
5. `artifact.list_actions` attempt — failed as documented in §0 (tool not available to this subagent).

## Open items for the parent agent / next phase

1. Re-run the five read actions (`listDesigns`, `listKnowledge`, `listLearnedDesigns`, `listTeachingMaterials`, `listProjects`) from an agent with artifact action access; replace the MEMORY.md-sourced counts in §3 with fresh numbers, including teaching-material titles/statuses and the project count.
2. With Admin auth (Limon's PIN), capture `getDesignGeometry` for LEARNSMALL1 and the learning-feed contents before the old app is abandoned.
3. Confirm the live user count (no read for it was recorded) and decide the migration message for existing users (re-register on the new app).
4. Obtain Limon's Cloudflare + GitHub accounts (the deployment blocker) and his decision on the rebuild go-ahead.
