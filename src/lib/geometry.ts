// Shared geometry types + real CAD exporters (DXF / SVG / STL).
// Geometry is the parsed owner DXF data: 2D polylines in UNKNOWN source units
// ($INSUNITS = 0 in every source file). Units are never guessed — exports carry
// the 'unknown' unit flag and the UI must say so.

export interface Polyline {
  closed: boolean;
  points: [number, number][];
}

export interface DesignGeometry {
  slug: string;
  units: string; // 'unknown' for all seeded designs
  bounds: [number, number, number, number]; // [minx, miny, maxx, maxy]
  polylines: Polyline[];
}

export function parseGeometry(json: string): DesignGeometry {
  const g = JSON.parse(json) as DesignGeometry;
  if (!g || !Array.isArray(g.polylines)) throw new Error('invalid geometry json');
  return g;
}

export function geometryBounds(g: DesignGeometry): [number, number, number, number] {
  return g.bounds;
}

export function countClosed(g: DesignGeometry): number {
  return g.polylines.filter((p) => p.closed).length;
}

/** Build a standalone SVG document from the real stored geometry.
 * DISPLAY FLIP: SVG Y points DOWN, CAD Y points UP, so every Y is flipped
 * around the bounds centre line (y' = miny+maxy−y) — the same flip the
 * preview SVGs use (scripts/seed_parse.py) — so a downloaded SVG renders
 * right-side up, exactly as the preview the user saw (cornice at the top).
 * The viewBox is unchanged (flipped points span the same [miny, maxy]
 * range). toDxf / toStl are NOT flipped: they must stay CAD-correct. */
export function toSvg(g: DesignGeometry, opts?: { title?: string; stroke?: string }): string {
  const [minx, miny, maxx, maxy] = g.bounds;
  const w = maxx - minx;
  const h = maxy - miny;
  const yflip = miny + maxy;
  const pad = Math.max(w, h) * 0.03 + 1;
  const sw = Math.max(w, h) / 600;
  const stroke = opts?.stroke ?? '#111B2B';
  const title = opts?.title ?? `SR CNC EXPERT — ${g.slug} (2D, units unknown)`;
  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(minx - pad)} ${fmt(miny - pad)} ${fmt(w + 2 * pad)} ${fmt(h + 2 * pad)}" width="800" height="${Math.round((800 * (h + 2 * pad)) / (w + 2 * pad))}">`,
    `<title>${escapeXml(title)}</title>`,
    `<desc>Generated from the stored 2D geometry of design ${escapeXml(g.slug)}. Source units unknown — do not assume mm or inch.</desc>`,
    `<rect x="${fmt(minx - pad)}" y="${fmt(miny - pad)}" width="${fmt(w + 2 * pad)}" height="${fmt(h + 2 * pad)}" fill="#F4F1E9"/>`,
  ];
  for (const pl of g.polylines) {
    const pts = pl.points.map(([x, y]) => `${fmt(x)},${fmt(yflip - y)}`).join(' ');
    if (pl.closed) {
      parts.push(`<polygon points="${pts}" fill="none" stroke="${stroke}" stroke-width="${fmt(sw)}" stroke-linejoin="round"/>`);
    } else {
      parts.push(`<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}

/** Write a real AutoCAD R12 (AC1009) ASCII DXF from the stored polylines.
 *  Round-trips: re-openable by ezdxf / AutoCAD / VCarve / Aspire. */
export function toDxf(g: DesignGeometry): string {
  const out: string[] = [];
  const pair = (code: number, value: string | number) => {
    out.push(String(code).padStart(3, ' '));
    out.push(String(value));
  };
  pair(0, 'SECTION'); pair(2, 'HEADER');
  pair(9, '$ACADVER'); pair(1, 'AC1009');
  pair(9, '$INSUNITS'); pair(70, 0); // 0 = unitless, honest: source units unknown
  pair(0, 'ENDSEC');
  pair(0, 'SECTION'); pair(2, 'ENTITIES');
  for (const pl of g.polylines) {
    pair(0, 'POLYLINE');
    pair(8, '0');
    pair(66, 1);
    pair(70, pl.closed ? 1 : 0);
    for (const [x, y] of pl.points) {
      pair(0, 'VERTEX');
      pair(8, '0');
      pair(10, fmt(x));
      pair(20, fmt(y));
      pair(30, '0');
    }
    pair(0, 'SEQEND');
  }
  pair(0, 'ENDSEC');
  pair(0, 'EOF');
  return out.join('\n') + '\n';
}

/**
 * Extrude the CLOSED 2D polylines into a real ASCII STL mesh.
 * Top + bottom faces are triangulated with earcut; side walls are quads.
 * This is an honest extrusion of the 2D outline at `thickness` source units —
 * it is NOT a carved 2.5D relief and must be labelled as such in the UI.
 * Open polylines cannot form a solid and are skipped (reported in the header comment).
 */
import earcut from 'earcut';

export async function toStl(g: DesignGeometry, thickness: number): Promise<{ stl: string; used: number; skippedOpen: number; triangles: number }> {
  const closed = g.polylines.filter((p) => p.closed && p.points.length >= 3);
  const skippedOpen = g.polylines.length - closed.length;
  const tris: [number, number, number][][] = []; // triangles as [x,y,z] triples
  let used = 0;

  const v = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  const addTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    tris.push([a, b, c]);
  };

  for (const pl of closed) {
    // Drop a duplicated closing point if present.
    let pts = pl.points;
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
      pts = pts.slice(0, -1);
    }
    if (pts.length < 3) continue;
    // Signed area: reverse to CCW so earcut + normals are consistent.
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      area += x1 * y2 - x2 * y1;
    }
    if (area < 0) pts = [...pts].reverse();
    const flat: number[] = [];
    for (const [x, y] of pts) flat.push(x, y);
    let idx: number[];
    try {
      idx = earcut(flat);
    } catch {
      continue; // self-intersecting / degenerate contour: skip, never fake it
    }
    if (!idx || idx.length < 3) continue;
    used++;
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const a = pts[idx[i]];
      const b = pts[idx[i + 1]];
      const c = pts[idx[i + 2]];
      addTri(v(a[0], a[1], thickness), v(b[0], b[1], thickness), v(c[0], c[1], thickness)); // top
      addTri(v(c[0], c[1], 0), v(b[0], b[1], 0), v(a[0], a[1], 0)); // bottom
    }
    // Side walls.
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      addTri(v(a[0], a[1], 0), v(b[0], b[1], 0), v(b[0], b[1], thickness));
      addTri(v(a[0], a[1], 0), v(b[0], b[1], thickness), v(a[0], a[1], thickness));
    }
  }

  const lines: string[] = [
    `solid ${g.slug} (SR CNC EXPERT: extruded 2D outline, thickness ${thickness} source units; source units unknown)`,
  ];
  for (const [a, b, c] of tris) {
    const n = normal(a, b, c);
    lines.push(`  facet normal ${fmt(n[0])} ${fmt(n[1])} ${fmt(n[2])}`);
    lines.push('    outer loop');
    lines.push(`      vertex ${fmt(a[0])} ${fmt(a[1])} ${fmt(a[2])}`);
    lines.push(`      vertex ${fmt(b[0])} ${fmt(b[1])} ${fmt(b[2])}`);
    lines.push(`      vertex ${fmt(c[0])} ${fmt(c[1])} ${fmt(c[2])}`);
    lines.push('    endloop');
    lines.push('  endfacet');
  }
  lines.push(`endsolid ${g.slug}`);
  return { stl: lines.join('\n') + '\n', used, skippedOpen, triangles: tris.length };
}

function normal(a: [number, number, number], b: [number, number, number], c: [number, number, number]): [number, number, number] {
  const u: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w: [number, number, number] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: [number, number, number] = [
    u[1] * w[2] - u[2] * w[1],
    u[2] * w[0] - u[0] * w[2],
    u[0] * w[1] - u[1] * w[0],
  ];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

function fmt(n: number): string {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
