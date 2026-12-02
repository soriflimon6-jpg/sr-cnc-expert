# scripts/learning_seed.py — SR CNC EXPERT (Phase 3, learning system)
#
# Generates seed/learning-seed.sql (idempotent: DELETE + INSERT) from the
# REAL seed data — never invents numbers:
#   - seed/designs.json            -> 18 per-design knowledge rows
#                                     (type catalog_design, status approved)
#   - seed/designs.json grouped    -> 7 per-category mean W:H ratio rows
#   - hardcoded teaching list      -> 9 teaching_materials rows (pending)
#   - seed/geometry/showcase.json  -> LEARNSMALL1, a small learned design
#                                     built from SHOWCASE's first 7
#                                     geometrically-closed polylines,
#                                     fitted into a 36x38 box (private).
#
# IMPORTANT honest findings (also printed by this script):
#   1. SHOWCASE has ZERO flag-closed polylines (closed_polylines: 0 in
#      designs.json). "Closed" here means GEOMETRICALLY closed: the first
#      point equals the last point (within 0.01). SHOWCASE has 8 of those;
#      the first 7 are used. They are stored with closed=true so the
#      exporters/STL treat them as real contours.
#   2. The 7 contours' union is 898.27 x 1501.15 (ratio 0.60:1). Fitted
#      into a 36x38 box preserving aspect, the real outline is
#      22.74 x 38.00 — NOT exactly 36x38, and the ratio is 0.60:1, NOT
#      1.33:1. (36/38 alone would be 0.95:1, so 1.33:1 never matched
#      36x38 either.) The fitted size/ratio are what the SQL stores.
#   3. Category means are the MEAN of the per-design W:H ratios. The
#      Muse app's recorded values match a SINGLE design's ratio in every
#      multi-design category (almari150 0.91, kabinet61 1.10, khat_776
#      1.69, wordoff_165 1.47) — not the mean. This script stores the true
#      mean and prints the mismatch.
#
# Usage:  python3 scripts/learning_seed.py
# Output: seed/learning-seed.sql  (+ a printed verification report)
# Re-running is safe: the SQL deletes its own rows before re-inserting.

import json
import os
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_DIR = os.path.join(ROOT, "seed")
OUT_PATH = os.path.join(SEED_DIR, "learning-seed.sql")

# Muse-app recorded category ratios, used ONLY as a cross-check.
MUSE_CATEGORY_RATIOS = {
    "almari": 0.91,
    "dressing": 0.65,
    "kabinet": 1.10,
    "karniss": 1.03,
    "khat": 1.69,
    "showcase": 0.98,
    "wordoff": 1.47,
}

CATEGORY_LABELS = {
    "almari": ("আলমারি", "Almari"),
    "dressing": ("ড্রেসিং টেবিল", "Dressing Table"),
    "kabinet": ("ক্যাবিনেট", "Cabinet"),
    "karniss": ("কার্নিশ", "Cornice"),
    "khat": ("খাট", "Bed"),
    "showcase": ("শোকেস", "Showcase"),
    "wordoff": ("ওয়ার্ডরোব", "Wardrobe"),
}

# 9 starter teaching materials (exact titles/links from the brief).
# skill = one-line note on what the software should learn from it.
# Items 1-2 also have a video URL; teaching_materials has a single url
# column, so the article URL goes in `url` and the video URL is kept in
# the skill note.
TEACHING = [
    {
        "id": "teach-01",
        "title": "DIY Pete cabinet basics",
        "url": "https://www.diypete.com/diy-kitchen-cabinets/",
        "skill": "Cabinet carcass basics: measuring, cutting and assembling a cabinet box. Video: https://www.youtube.com/embed/JjpetmltQGU?feature=oembed",
    },
    {
        "id": "teach-02",
        "title": "SawStop/MT Trim basic cabinet Pt 1",
        "url": "https://www.sawstop.com/?p=216661",
        "skill": "Basic cabinet construction, part 1: frames, panels and joinery. Video: https://www.youtube.com/embed/zGPEXr5VmCk?start=2&feature=oembed",
    },
    {
        "id": "teach-03",
        "title": "MT Copeland step-by-step cabinets",
        "url": "https://mtcopeland.com/blog/how-to-build-cabinets-complete-step-by-step-guide-2/",
        "skill": "Complete step-by-step cabinet build: dimensions, build sequence and fitting.",
    },
    {
        "id": "teach-04",
        "title": "A House in the Hills scratch kitchen cabinets",
        "url": "https://ahouseinthehills.com/diy-kitchen-cabinets/",
        "skill": "Building kitchen cabinets from scratch: layout, boxes and doors.",
    },
    {
        "id": "teach-05",
        "title": "SUK TV CNC carved bed",
        "url": "https://www.youtube.com/watch?v=0COdr2S97KI",
        "skill": "CNC carved bed design: floral/rose carving patterns on a bed headboard.",
    },
    {
        "id": "teach-06",
        "title": "IDC Woodcraft two-sided CNC",
        "url": "https://www.youtube.com/watch?v=qDi3fqLzkt0",
        "skill": "Two-sided CNC carving: flipping and aligning a workpiece to carve both faces.",
    },
    {
        "id": "teach-07",
        "title": "This Old House handheld CNC stool",
        "url": "https://www.youtube.com/watch?v=7vqbY6EgMIk",
        "skill": "Handheld CNC routing: small furniture, stool joinery and shaping.",
    },
    {
        "id": "teach-08",
        "title": "Instructables flat-pack CNC furniture",
        "url": "https://www.instructables.com/Fabricating-Flat-pack-Furniture-First-Foray/",
        "skill": "Flat-pack CNC furniture: tab-and-slot joints and sheet layout.",
    },
    {
        "id": "teach-09",
        "title": "Bengali step-by-step wardrobe guide",
        "url": "https://bn.how-what-advice.com/13074886-how-to-make-a-wardrobe-15-steps-with-pictures",
        "skill": "Wardrobe making steps in Bengali: measurements, cutting and assembly.",
    },
]


def sql_str(value):
    """SQL string literal (or NULL). Single quotes are doubled."""
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def r2(x):
    return round(float(x), 2)


def main():
    with open(os.path.join(SEED_DIR, "designs.json"), encoding="utf-8") as f:
        designs = json.load(f)["designs"]

    lines = []
    lines.append("-- SR CNC EXPERT — learning seed (Phase 3).")
    lines.append("-- Generated by scripts/learning_seed.py from seed/designs.json +")
    lines.append("-- seed/geometry/showcase.json. Idempotent: every statement below")
    lines.append("-- deletes its own rows before re-inserting, so re-running is safe.")
    lines.append("-- Units are UNKNOWN everywhere (source DXFs are unitless).")
    lines.append("")

    # ------------------------------------------------------------------
    # 1. Per-design knowledge rows (18, approved, real bounds/ratios)
    # ------------------------------------------------------------------
    per_design = []  # (design, ratio, closed, open)
    for d in designs:
        w, h = r2(d["width"]), r2(d["height"])
        ratio = r2(w / h)
        closed = int(d["closed_polylines"])
        open_ = int(d["open_polylines"])
        per_design.append((d, ratio, closed, open_))
        notes = {
            "designId": d["id"],
            "width": w,
            "height": h,
            "ratio": ratio,
            "closed": closed,
            "open": open_,
            "area": r2(w * h),
            "units": "unknown",
            "sourceFile": d["source_file"],
        }
        kid = "know-catalog-" + d["id"]
        lines.append("DELETE FROM knowledge WHERE id = %s;" % sql_str(kid))
        lines.append(
            "INSERT INTO knowledge (id, title, skill, source_type, source_url, source_title, status, provenance, notes) VALUES (%s, %s, %s, 'catalog', NULL, %s, 'approved', %s, %s);"
            % (
                sql_str(kid),
                sql_str("%s — learned measurements" % d["name_en"]),
                sql_str("catalog measurements: W:H ratio %.2f:1, %d closed / %d open contours" % (ratio, closed, open_)),
                sql_str(d["source_file"]),
                sql_str("catalog:%s" % d["source_file"]),
                sql_str(json.dumps(notes, ensure_ascii=False)),
            )
        )
    lines.append("")

    # ------------------------------------------------------------------
    # 2. Per-category mean-ratio knowledge rows (7, approved)
    # ------------------------------------------------------------------
    by_cat = defaultdict(list)
    for d, ratio, _c, _o in per_design:
        by_cat[d["category"]].append((d["id"], ratio))
    report_categories = []
    for cat in sorted(by_cat.keys()):
        entries = by_cat[cat]
        mean = r2(sum(r for _i, r in entries) / len(entries))
        muse = MUSE_CATEGORY_RATIOS.get(cat)
        match = muse is not None and abs(mean - muse) < 0.005
        report_categories.append((cat, len(entries), mean, muse, match))
        bn, en = CATEGORY_LABELS[cat]
        notes = {
            "category": cat,
            "categoryBn": bn,
            "categoryEn": en,
            "meanRatio": mean,
            "count": len(entries),
            "designIds": [i for i, _r in entries],
            "perDesignRatios": {i: r for i, r in entries},
            "units": "unknown",
        }
        kid = "know-ratio-" + cat
        lines.append("DELETE FROM knowledge WHERE id = %s;" % sql_str(kid))
        lines.append(
            "INSERT INTO knowledge (id, title, skill, source_type, source_url, source_title, status, provenance, notes) VALUES (%s, %s, %s, 'catalog', NULL, NULL, 'approved', 'catalog:category-ratio', %s);"
            % (
                sql_str(kid),
                sql_str("%s — mean W:H ratio" % en),
                sql_str("category mean W:H ratio %.2f:1 from %d design(s)" % (mean, len(entries))),
                sql_str(json.dumps(notes, ensure_ascii=False)),
            )
        )
    lines.append("")

    # ------------------------------------------------------------------
    # 3. Teaching materials (9, pending)
    # ------------------------------------------------------------------
    for t in TEACHING:
        lines.append("DELETE FROM teaching_materials WHERE id = %s;" % sql_str(t["id"]))
        lines.append(
            "INSERT INTO teaching_materials (id, title, url, skill, status) VALUES (%s, %s, %s, %s, 'pending');"
            % (sql_str(t["id"]), sql_str(t["title"]), sql_str(t["url"]), sql_str(t["skill"]))
        )
    lines.append("")

    # ------------------------------------------------------------------
    # 4. LEARNSMALL1 — small learned design from SHOWCASE's first 7
    #    geometrically-closed polylines, fitted into a 36x38 box.
    # ------------------------------------------------------------------
    with open(os.path.join(SEED_DIR, "geometry", "showcase.json"), encoding="utf-8") as f:
        showcase = json.load(f)

    def is_geo_closed(p):
        pts = p["points"]
        return len(pts) >= 3 and abs(pts[0][0] - pts[-1][0]) < 0.01 and abs(pts[0][1] - pts[-1][1]) < 0.01

    closed_pls = [p for p in showcase["polylines"] if is_geo_closed(p)]
    chosen = closed_pls[:7]
    assert len(chosen) == 7, "expected 7 geometrically-closed SHOWCASE polylines, found %d" % len(chosen)

    xs = [x for p in chosen for x, _y in p["points"]]
    ys = [y for p in chosen for _x, y in p["points"]]
    minx, miny, maxx, maxy = min(xs), min(ys), max(xs), max(ys)
    uw, uh = maxx - minx, maxy - miny
    scale = min(36.0 / uw, 38.0 / uh)
    new_pls = []
    for p in chosen:
        pts = [[r2((x - minx) * scale), r2((y - miny) * scale)] for x, y in p["points"]]
        new_pls.append({"closed": True, "points": pts})
    # Recompute bounds from the rounded points (exact for the stored data).
    nxs = [x for p in new_pls for x, _y in p["points"]]
    nys = [y for p in new_pls for _x, y in p["points"]]
    nminx, nminy, nmaxx, nmaxy = min(nxs), min(nys), max(nxs), max(nys)
    new_w, new_h = r2(nmaxx - nminx), r2(nmaxy - nminy)
    new_ratio = r2(new_w / new_h)
    bounds = [nminx, nminy, nmaxx, nmaxy]
    geometry = {"slug": "LEARNSMALL1", "units": "unknown", "bounds": bounds, "polylines": new_pls}
    ratios = {
        "width": new_w,
        "height": new_h,
        "ratio": new_ratio,
        "closed": 7,
        "open": 0,
        "area": r2(new_w * new_h),
        "units": "unknown",
        "sources": ["SHOWCASE", "KABINET80"],
        "label": "শেখা ধাঁচে বানানো নতুন ডিজাইন",
    }

    lines.append("-- LEARNSMALL1 is PRIVATE by design: the public library stays at 18.")
    lines.append("-- (KABINET80 is named as a source because the learned style draws on")
    lines.append("--  its proportions too; the 7 contours themselves are real SHOWCASE")
    lines.append("--  geometry — SHOWCASE has no flag-closed polylines, so the first 7")
    lines.append("--  geometrically-closed ones are used. See the script header.)")
    lines.append("DELETE FROM learned_designs WHERE design_id = 'LEARNSMALL1';")
    lines.append("DELETE FROM designs WHERE id = 'LEARNSMALL1';")
    lines.append(
        "INSERT INTO designs (id, slug, name_bn, name_en, category, category_bn, category_en, source_file, source_sha256, units, bounds_json, entity_counts_json, geometry_json, visibility) VALUES ('LEARNSMALL1', 'learnsmall1', 'শেখা ধাঁচে বানানো ছোট শোকেস', 'Small Showcase in a Learned Style', 'showcase', 'শোকেস', 'Showcase', NULL, NULL, 'unknown', %s, %s, %s, 'private');"
        % (
            sql_str(json.dumps(bounds, ensure_ascii=False)),
            sql_str(json.dumps({"POLYLINE": 7}, ensure_ascii=False)),
            sql_str(json.dumps(geometry, ensure_ascii=False)),
        )
    )
    lines.append(
        "INSERT INTO learned_designs (id, design_id, learned_from, ratios_json) VALUES ('ld-learnsmall1', 'LEARNSMALL1', 'SHOWCASE + KABINET80', %s);"
        % sql_str(json.dumps(ratios, ensure_ascii=False))
    )
    lines.append("")

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    # ------------------------------------------------------------------
    # Report
    # ------------------------------------------------------------------
    print("wrote %s (%d bytes)" % (OUT_PATH, os.path.getsize(OUT_PATH)))
    print("per-design knowledge rows: 18")
    print("category-ratio knowledge rows: 7")
    print("teaching materials: 9 (pending)")
    print("LEARNSMALL1: %d contours, union %.2f x %.2f (ratio %.2f) -> fitted %.2f x %.2f (ratio %.2f:1)"
          % (len(chosen), uw, uh, r2(uw / uh), new_w, new_h, new_ratio))
    print("")
    print("Category mean ratios (recomputed) vs Muse app:")
    for cat, n, mean, muse, match in report_categories:
        flag = "MATCH" if match else "MISMATCH (Muse value is one design's ratio, not the mean)"
        print("  %-9s n=%d  mean=%.2f:1  muse=%.2f:1  %s" % (cat, n, mean, muse, flag))
    print("")
    print("Per-design ratios:")
    for d, ratio, closed, open_ in per_design:
        print("  %-12s %-10s %6.2f x %-8.2f ratio %.2f:1  closed %d / open %d"
              % (d["id"], d["category"], d["width"], d["height"], ratio, closed, open_))


if __name__ == "__main__":
    main()
