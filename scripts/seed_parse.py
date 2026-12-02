"""Parse the 18 unique owner DXF files into compact seed geometry + SVG previews.
Source files stay in ~/workspace/user/files/ (owner's files, ~111 MB) - NOT copied.
Outputs: seed/designs.json, seed/geometry/<slug>.json, seed/seed.sql, public/previews/<slug>.svg,
          seed/seed-report.json, seed/seed-report.md
"""
import ezdxf, hashlib, json, math, os, glob, collections, re

SRC_DIR = '/home/hatch/workspace/user/files'
OUT = '/home/hatch/workspace/sr-cnc-expert-public'
BN_DIGITS = str.maketrans('0123456789', '০১২৩৪৫৬৭৮৯')

CATS = {
 'ALMARI':   ('almari',   'আলমারি',        'Almari'),
 'DRESSING': ('dressing', 'ড্রেসিং টেবিল',  'Dressing Table'),
 'KABINET':  ('kabinet',  'ক্যাবিনেট',       'Cabinet'),
 'KARNISS':  ('karniss',  'কার্নিশ',        'Cornice'),
 'KHAT':     ('khat',     'খাট',           'Bed'),
 'SHOWCASE': ('showcase', 'শোকেস',         'Showcase'),
 'WORDOFF':  ('wordoff',  'ওয়ার্ডরোব',      'Wardrobe'),
}

def slugify(fname):
    base = fname[len('CNC_EXPERT_'):-len('.dxf')]
    return base.lower()

def bn_num(s):
    return s.translate(BN_DIGITS)

def dp_simplify(pts, tol):
    """Douglas-Peucker, iterative."""
    if len(pts) <= 2 or tol <= 0:
        return pts
    keep = [False]*len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts)-1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx-ax, by-ay
        seg = math.hypot(dx, dy) or 1.0
        worst, wi = 0.0, -1
        for i in range(a+1, b):
            px, py = pts[i]
            d = abs((px-ax)*dy - (py-ay)*dx) / seg
            if d > worst:
                worst, wi = d, i
        if worst > tol:
            keep[wi] = True
            stack.append((a, wi)); stack.append((wi, b))
    return [p for p, k in zip(pts, keep) if k]

def circle_poly(cx, cy, r, n=48):
    return [[round(cx + r*math.cos(2*math.pi*i/n), 3), round(cy + r*math.sin(2*math.pi*i/n), 3)] for i in range(n)]

def svg_preview(slug, polylines, bounds, counts):
    minx, miny, maxx, maxy = bounds
    w, h = maxx-minx, maxy-miny
    pad = max(w, h) * 0.03 + 1
    vb = f"{minx-pad:.2f} {miny-pad:.2f} {w+2*pad:.2f} {h+2*pad:.2f}"
    sw = max(w, h) / 600.0
    # DISPLAY ONLY: SVG Y points DOWN, CAD Y points UP. Flip every Y around
    # the bounds centre line (y' = miny+maxy-y) so the preview renders
    # right-side up (cornice/strip at the top, panels below). The viewBox
    # stays the same — flipped points span the same [miny, maxy] range —
    # and the stored geometry + all DXF/SVG/STL exports keep raw CAD
    # coordinates, untouched.
    yflip = miny + maxy
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="800" height="{800*(h+2*pad)/(w+2*pad):.0f}" role="img" aria-label="2D preview of {slug}">',
             '<rect x="%s" y="%s" width="%s" height="%s" fill="#F4F1E9"/>' % (f"{minx-pad:.2f}", f"{miny-pad:.2f}", f"{w+2*pad:.2f}", f"{h+2*pad:.2f}")]
    for pl in polylines:
        pts = ' '.join(f"{x:.2f},{yflip-y:.2f}" for x, y in pl['points'])
        if pl['closed']:
            parts.append(f'<polygon points="{pts}" fill="none" stroke="#111B2B" stroke-width="{sw:.3f}" stroke-linejoin="round"/>')
        else:
            parts.append(f'<polyline points="{pts}" fill="none" stroke="#111B2B" stroke-width="{sw:.3f}" stroke-linecap="round" stroke-linejoin="round"/>')
    parts.append('</svg>')
    return '\n'.join(parts)

designs, report = [], []
seen_hashes = {}
for f in sorted(glob.glob(os.path.join(SRC_DIR, '*.dxf'))):
    fname = os.path.basename(f)
    raw = open(f, 'rb').read()
    h = hashlib.sha256(raw).hexdigest()
    if h in seen_hashes:
        report.append({'file': fname, 'duplicate_of': seen_hashes[h], 'sha256': h, 'skipped': True})
        continue
    seen_hashes[h] = fname
    doc = ezdxf.readfile(f)
    msp = doc.modelspace()
    counts = collections.Counter(e.dxftype() for e in msp)
    units = doc.units  # 0 = unitless
    assert units == 0, f"unexpected units {units} in {fname}"
    polylines = []
    raw_vertices = 0
    for e in msp:
        t = e.dxftype()
        if t == 'POLYLINE':
            pts = [(round(float(v.dxf.location.x), 3), round(float(v.dxf.location.y), 3)) for v in e.vertices]
            closed = bool(e.is_closed)
            if len(pts) >= 2:
                raw_vertices += len(pts)
                polylines.append({'closed': closed, 'points': [list(p) for p in pts]})
        elif t == 'CIRCLE':
            c = e.dxf.center; r = float(e.dxf.radius)
            raw_vertices += 48
            polylines.append({'closed': True, 'points': circle_poly(float(c.x), float(c.y), r)})
        else:
            # LWPOLYLINE / LINE / ARC / SPLINE etc: none observed in this corpus; count only
            pass
    # bounds
    xs = [p[0] for pl in polylines for p in pl['points']]
    ys = [p[1] for pl in polylines for p in pl['points']]
    bounds = [min(xs), min(ys), max(xs), max(ys)]
    bw, bh = bounds[2]-bounds[0], bounds[3]-bounds[1]
    diag = math.hypot(bw, bh)
    tol = diag * 0.0005
    kept_vertices = 0
    simp = []
    for pl in polylines:
        pts = [tuple(p) for p in pl['points']]
        # drop consecutive duplicates
        ded = [pts[0]] + [p for i, p in enumerate(pts[1:], 1) if p != pts[i-1]]
        s = dp_simplify(ded, tol)
        if len(s) >= 2:
            simp.append({'closed': pl['closed'], 'points': [[round(x, 2), round(y, 2)] for x, y in s]})
            kept_vertices += len(s)
    slug = slugify(fname)
    stem = os.path.splitext(fname)[0][len('CNC_EXPERT_'):]
    m = re.match(r'([A-Z]+?)(?:_?(\d+))?$', stem)
    catkey = m.group(1); num = m.group(2) or ''
    cat_slug, cat_bn, cat_en = CATS[catkey]
    name_en = f"{cat_en} {num}".strip()
    name_bn = f"{cat_bn} {bn_num(num)}".strip()
    geo = {'slug': slug, 'units': 'unknown', 'bounds': [round(v, 2) for v in bounds],
           'polylines': simp}
    gpath = os.path.join(OUT, 'seed', 'geometry', slug + '.json')
    with open(gpath, 'w') as fh:
        json.dump(geo, fh, separators=(',', ':'))
    svg = svg_preview(slug, simp, bounds, counts)
    with open(os.path.join(OUT, 'public', 'previews', slug + '.svg'), 'w') as fh:
        fh.write(svg)
    meta = {
        'id': slug, 'slug': slug, 'name_bn': name_bn, 'name_en': name_en,
        'category': cat_slug, 'category_bn': cat_bn, 'category_en': cat_en,
        'source_file': fname, 'source_sha256': h, 'source_bytes': len(raw),
        'dxf_version': doc.dxfversion, 'units': 'unknown',
        'bounds': [round(v, 2) for v in bounds],
        'width': round(bw, 2), 'height': round(bh, 2),
        'entity_counts': dict(counts),
        'polylines': len(simp),
        'closed_polylines': sum(1 for p in simp if p['closed']),
        'open_polylines': sum(1 for p in simp if not p['closed']),
        'vertices_raw': raw_vertices, 'vertices_kept': kept_vertices,
        'geometry_file': f'seed/geometry/{slug}.json',
        'preview_svg': f'/previews/{slug}.svg',
        'preview_png': f'/previews/{slug}.png',
        'visibility': 'public',
    }
    designs.append(meta)
    report.append({'file': fname, 'sha256': h, 'dxf_version': doc.dxfversion,
                   'units': 'unknown', 'entities': dict(counts),
                   'bounds': meta['bounds'], 'polylines': len(simp),
                   'vertices_raw': raw_vertices, 'vertices_kept': kept_vertices,
                   'geometry_bytes': os.path.getsize(gpath), 'svg_bytes': len(svg.encode())})
    print(f"{slug}: entities={sum(counts.values())} polys={len(simp)} closed={meta['closed_polylines']} verts {raw_vertices}->{kept_vertices} bounds w={bw:.1f} h={bh:.1f} geo={os.path.getsize(gpath)}B")

designs.sort(key=lambda d: (d['category'], d['name_en']))
with open(os.path.join(OUT, 'seed', 'designs.json'), 'w') as fh:
    json.dump({'generated_from': 'owner DXF files in ~/workspace/user/files (not copied into repo)',
               'units': 'unknown - DXF $INSUNITS is 0 (unitless) in every file; never assume mm/inch',
               'count': len(designs), 'designs': designs}, fh, indent=1, ensure_ascii=False)

# seed.sql
def sql_str(s):
    return "'" + s.replace("'", "''") + "'"
lines = ['-- SR CNC EXPERT seed: 18 public designs parsed from owner DXF files.',
         '-- Generated by scripts/seed_parse.py. Units are UNKNOWN (unitless) in source DXFs.',
         '-- Re-run: python3 scripts/seed_parse.py && wrangler d1 execute sr-cnc-expert --local --file=seed/seed.sql',
         'PRAGMA foreign_keys=ON;', '']
for d in designs:
    geo = open(os.path.join(OUT, 'seed', 'geometry', d['slug'] + '.json')).read()
    lines.append(
        "INSERT INTO designs (id, slug, name_bn, name_en, category, category_bn, category_en, source_file, source_sha256, units, bounds_json, entity_counts_json, geometry_json, visibility, created_at) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'unknown', %s, %s, %s, 'public', datetime('now')) ON CONFLICT(id) DO UPDATE SET geometry_json=excluded.geometry_json, bounds_json=excluded.bounds_json, entity_counts_json=excluded.entity_counts_json, source_sha256=excluded.source_sha256;"
        % (sql_str(d['id']), sql_str(d['slug']), sql_str(d['name_bn']), sql_str(d['name_en']),
           sql_str(d['category']), sql_str(d['category_bn']), sql_str(d['category_en']),
           sql_str(d['source_file']), sql_str(d['source_sha256']),
           sql_str(json.dumps(d['bounds'], ensure_ascii=False)),
           sql_str(json.dumps(d['entity_counts'], ensure_ascii=False)),
           sql_str(geo)))
with open(os.path.join(OUT, 'seed', 'seed.sql'), 'w') as fh:
    fh.write('\n'.join(lines) + '\n')

# seed-chunked.sql — wrangler-safe version: D1's execute path rejects statements
# over ~100 KB, so each design's geometry is inserted in ~40 KB literal chunks.
# Idempotent: DELETEs the row first, so re-running never double-appends.
CHUNK = 40000
clines = ['-- SR CNC EXPERT seed (wrangler-safe, chunked). Generated by scripts/seed_parse.py.',
          '-- Run: wrangler d1 execute sr-cnc-expert --local --file=seed/seed-chunked.sql',
          '-- Remote (after account setup): same command with --remote.',
          'PRAGMA foreign_keys=ON;', '']
for d in designs:
    geo = open(os.path.join(OUT, 'seed', 'geometry', d['slug'] + '.json')).read()
    clines.append(f"DELETE FROM designs WHERE id={sql_str(d['id'])};")
    first, rest = geo[:CHUNK], geo[CHUNK:]
    clines.append(
        "INSERT INTO designs (id, slug, name_bn, name_en, category, category_bn, category_en, source_file, source_sha256, units, bounds_json, entity_counts_json, geometry_json, visibility, created_at) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'unknown', %s, %s, %s, 'public', datetime('now'));"
        % (sql_str(d['id']), sql_str(d['slug']), sql_str(d['name_bn']), sql_str(d['name_en']),
           sql_str(d['category']), sql_str(d['category_bn']), sql_str(d['category_en']),
           sql_str(d['source_file']), sql_str(d['source_sha256']),
           sql_str(json.dumps(d['bounds'], ensure_ascii=False)),
           sql_str(json.dumps(d['entity_counts'], ensure_ascii=False)),
           sql_str(first)))
    for i in range(0, len(rest), CHUNK):
        clines.append(f"UPDATE designs SET geometry_json = geometry_json || {sql_str(rest[i:i+CHUNK])} WHERE id={sql_str(d['id'])};")
    clines.append('')
with open(os.path.join(OUT, 'seed', 'seed-chunked.sql'), 'w') as fh:
    fh.write('\n'.join(clines) + '\n')
print('seed-chunked.sql bytes:', os.path.getsize(os.path.join(OUT, 'seed', 'seed-chunked.sql')))
with open(os.path.join(OUT, 'seed', 'seed-report.json'), 'w') as fh:
    json.dump(report, fh, indent=1, ensure_ascii=False)
print('designs:', len(designs))
print('total geometry bytes:', sum(r.get('geometry_bytes', 0) for r in report))
print('seed.sql bytes:', os.path.getsize(os.path.join(OUT, 'seed', 'seed.sql')))
