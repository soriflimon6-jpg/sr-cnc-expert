// Minimal ASCII DXF R12 parser for SR CNC EXPERT uploads (Phase 4).
// Runs in a Cloudflare Worker: no Node APIs, no DOM, plain string parsing.
// Supported entities: POLYLINE (+VERTEX/SEQEND), LWPOLYLINE, LINE, CIRCLE.
// CIRCLEs are flattened to 48-gon closed polylines, exactly like the Phase 1
// seed parser did (seed-report.md), so the stored geometry shape matches the
// seeded designs: { slug, units, bounds, polylines: [{closed, points}] }.
// $INSUNITS from the HEADER is honoured (1 = inch, 4 = mm, otherwise
// 'unknown') — never guessed. Throws on malformed input / absurd sizes;
// callers turn that into a 400 with an honest message.

export interface ParsedPolyline {
  closed: boolean;
  points: [number, number][];
}

export interface ParsedCircle {
  center: [number, number];
  radius: number;
}

export interface ParsedDxf {
  polylines: ParsedPolyline[];
  circles: ParsedCircle[];
  bounds: [number, number, number, number] | null;
  counts: Record<string, number>;
  units: 'unknown' | 'mm' | 'inch';
}

const MAX_POINTS = 200_000; // sanity cap: a bigger file is rejected, not truncated
const CIRCLE_SEGMENTS = 48;

interface CodeValue {
  code: number;
  value: string;
}

/** Split ASCII DXF text into (code, value) pairs. */
function pairs(text: string): CodeValue[] {
  const lines = text.split(/\r\n|\r|\n/);
  const out: CodeValue[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) continue;
    out.push({ code, value: lines[i + 1] });
  }
  return out;
}

function num(s: string): number {
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

export function parseDxf(text: string): ParsedDxf {
  const trimmed = text.replace(/^\uFEFF/, '');
  if (!trimmed.startsWith('  0') && !trimmed.startsWith('0\n') && !trimmed.startsWith('0\r')) {
    throw new Error('Not a DXF file: expected section markers starting with "  0".');
  }
  if (!trimmed.includes('SECTION')) {
    throw new Error('Not a DXF file: no SECTION found.');
  }
  const pv = pairs(trimmed);
  const polylines: ParsedPolyline[] = [];
  const circles: ParsedCircle[] = [];
  const counts: Record<string, number> = {};
  let units: 'unknown' | 'mm' | 'inch' = 'unknown';
  let totalPoints = 0;

  let minx = Infinity;
  let miny = Infinity;
  let maxx = -Infinity;
  let maxy = -Infinity;
  const eat = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minx) minx = x;
    if (y < miny) miny = y;
    if (x > maxx) maxx = x;
    if (y > maxy) maxy = y;
  };

  let i = 0;
  let inHeader = false;
  let headerVar = '';
  while (i < pv.length) {
    const { code, value } = pv[i];
    if (code === 0) {
      const type = value.trim().toUpperCase();
      if (type === 'SECTION') {
        // Next code-2 value is the section name.
        const namePair = pv[i + 1];
        inHeader = namePair !== undefined && namePair.code === 2 && namePair.value.trim().toUpperCase() === 'HEADER';
        i += 1;
        continue;
      }
      if (type === 'ENDSEC') {
        inHeader = false;
        i += 1;
        continue;
      }
      if (type === 'EOF') break;
      if (type === 'POLYLINE') {
        counts.POLYLINE = (counts.POLYLINE ?? 0) + 1;
        let closed = false;
        const pts: [number, number][] = [];
        i += 1;
        let curX: number | null = null;
        let curY: number | null = null;
        while (i < pv.length) {
          const p = pv[i];
          if (p.code === 0) {
            const t = p.value.trim().toUpperCase();
            if (t === 'VERTEX') {
              curX = null;
              curY = null;
              i += 1;
              continue;
            }
            if (t === 'SEQEND') {
              i += 1;
              break;
            }
            break; // next entity — polyline ends without SEQEND (tolerate)
          }
          if (p.code === 70) closed = (parseInt(p.value, 10) & 1) === 1;
          if (p.code === 10) curX = num(p.value);
          if (p.code === 20) {
            curY = num(p.value);
            if (curX !== null) {
              pts.push([curX, curY]);
              eat(curX, curY);
              totalPoints += 1;
              if (totalPoints > MAX_POINTS) throw new Error('DXF has too many vertices (over 200,000).');
              curX = null;
              curY = null;
            }
          }
          i += 1;
        }
        // Drop a duplicated closing point; keep the closed flag.
        if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
          pts.pop();
        }
        if (pts.length >= 2) polylines.push({ closed, points: pts });
        counts.VERTEX = (counts.VERTEX ?? 0) + pts.length;
        continue;
      }
      if (type === 'LWPOLYLINE') {
        counts.LWPOLYLINE = (counts.LWPOLYLINE ?? 0) + 1;
        counts.POLYLINE = (counts.POLYLINE ?? 0) + 1;
        let closed = false;
        const pts: [number, number][] = [];
        i += 1;
        let curX: number | null = null;
        while (i < pv.length && pv[i].code !== 0) {
          const p = pv[i];
          if (p.code === 70) closed = (parseInt(p.value, 10) & 1) === 1;
          if (p.code === 10) curX = num(p.value);
          if (p.code === 20 && curX !== null) {
            pts.push([curX, num(p.value)]);
            eat(curX, num(p.value));
            totalPoints += 1;
            if (totalPoints > MAX_POINTS) throw new Error('DXF has too many vertices (over 200,000).');
            curX = null;
          }
          i += 1;
        }
        if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
        if (pts.length >= 2) polylines.push({ closed, points: pts });
        counts.VERTEX = (counts.VERTEX ?? 0) + pts.length;
        continue;
      }
      if (type === 'LINE') {
        counts.LINE = (counts.LINE ?? 0) + 1;
        let x1: number | null = null;
        let y1: number | null = null;
        let x2: number | null = null;
        let y2: number | null = null;
        i += 1;
        while (i < pv.length && pv[i].code !== 0) {
          const p = pv[i];
          if (p.code === 10) x1 = num(p.value);
          if (p.code === 20) y1 = num(p.value);
          if (p.code === 11) x2 = num(p.value);
          if (p.code === 21) y2 = num(p.value);
          i += 1;
        }
        if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
          polylines.push({ closed: false, points: [[x1, y1], [x2, y2]] });
          eat(x1, y1);
          eat(x2, y2);
          totalPoints += 2;
        }
        continue;
      }
      if (type === 'CIRCLE') {
        counts.CIRCLE = (counts.CIRCLE ?? 0) + 1;
        let cx: number | null = null;
        let cy: number | null = null;
        let r: number | null = null;
        i += 1;
        while (i < pv.length && pv[i].code !== 0) {
          const p = pv[i];
          if (p.code === 10) cx = num(p.value);
          if (p.code === 20) cy = num(p.value);
          if (p.code === 40) r = num(p.value);
          i += 1;
        }
        if (cx !== null && cy !== null && r !== null && r > 0) {
          circles.push({ center: [cx, cy], radius: r });
          eat(cx - r, cy - r);
          eat(cx + r, cy + r);
          // Flatten to a 48-gon so the stored geometry matches the seed shape.
          const pts: [number, number][] = [];
          for (let k = 0; k < CIRCLE_SEGMENTS; k++) {
            const a = (2 * Math.PI * k) / CIRCLE_SEGMENTS;
            pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
          }
          polylines.push({ closed: true, points: pts });
        }
        continue;
      }
      i += 1;
      continue;
    }
    // HEADER variable tracking: 9 = $VARNAME, 70 = its integer value.
    if (inHeader && code === 9) headerVar = value.trim().toUpperCase();
    if (inHeader && code === 70 && headerVar === '$INSUNITS') {
      const v = parseInt(value, 10);
      if (v === 1) units = 'inch';
      else if (v === 4) units = 'mm';
      headerVar = '';
    }
    i += 1;
  }

  const bounds: ParsedDxf['bounds'] =
    minx === Infinity ? null : [round3(minx), round3(miny), round3(maxx), round3(maxy)];
  return { polylines, circles, bounds, counts, units };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Geometry object in the exact shape the seed uses (geometry_json). */
export function dxfToGeometry(
  parsed: ParsedDxf,
  slug: string,
): { slug: string; units: string; bounds: [number, number, number, number]; polylines: ParsedPolyline[] } {
  return {
    slug,
    units: parsed.units,
    bounds: parsed.bounds ?? [0, 0, 0, 0],
    polylines: parsed.polylines,
  };
}
