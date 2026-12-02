// SVG + STL parsing and magic-byte sniffing for uploads (Phase 4).
// Worker-safe: regex / DataView only, no DOM, no Node APIs.
// SVG: <polygon>/<polyline> points + simple <path d="M/L/H/V/Z"> (absolute
// and relative). Coordinates are stored raw (no viewBox transform applied —
// the stored bounds are the raw coordinate bounds, labelled honestly).
// STL: ASCII ('solid' + 'facet') or binary (84-byte header + uint32 count).
// The 2D geometry stored for an STL is the real boundary of the projected
// triangles (edges used by exactly one triangle, chained into polylines) —
// never invented, never a full triangulation dump.

import type { ParsedPolyline } from './dxf-parse';

export interface ParsedVector {
  polylines: ParsedPolyline[];
  bounds: [number, number, number, number] | null;
  counts: Record<string, number>;
}

function computeBounds(polylines: ParsedPolyline[]): ParsedVector['bounds'] {
  let minx = Infinity;
  let miny = Infinity;
  let maxx = -Infinity;
  let maxy = -Infinity;
  for (const pl of polylines) {
    for (const [x, y] of pl.points) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x < minx) minx = x;
      if (y < miny) miny = y;
      if (x > maxx) maxx = x;
      if (y > maxy) maxy = y;
    }
  }
  if (minx === Infinity) return null;
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return [r(minx), r(miny), r(maxx), r(maxy)];
}

// ---------------------------------------------------------------------------
// Magic-byte sniffing
// ---------------------------------------------------------------------------

export type SniffedKind = 'dxf' | 'svg' | 'stl-ascii' | 'stl-binary' | 'jpeg' | 'png' | 'webp' | 'gif' | 'pdf' | 'zip' | 'json' | 'mp4' | 'unknown';

export function sniffBytes(bytes: Uint8Array): SniffedKind {
  const head = bytes.subarray(0, 2048);
  const text = new TextDecoder('utf-8', { fatal: false }).decode(head).trimStart();
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return 'webp';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'gif';
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'pdf';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return 'zip';
  if (text.startsWith('{') || text.startsWith('[')) return 'json';
  if (text.startsWith('  0') || text.startsWith('0\n') || text.startsWith('0\r')) return 'dxf';
  if (/<svg[\s>]/.test(text.slice(0, 4096))) return 'svg';
  if (text.startsWith('solid') && text.includes('facet')) return 'stl-ascii';
  if (bytes.length >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(80, true);
    if (count > 0 && bytes.length === 84 + count * 50) return 'stl-binary';
  }
  if (bytes.length > 12 && text.slice(4, 8) === 'ftyp') return 'mp4';
  return 'unknown';
}

export function isPhotoKind(kind: SniffedKind): boolean {
  return kind === 'jpeg' || kind === 'png' || kind === 'webp' || kind === 'gif';
}

// ---------------------------------------------------------------------------
// Learning-material sniff allowlist + safe served content-type
// ---------------------------------------------------------------------------

/** Sniffed kinds a learning-material file may actually be, by extension. */
export const LEARNING_SNIFF_ALLOWLIST: Record<string, SniffedKind[]> = {
  '.dxf': ['dxf'],
  '.svg': ['svg'],
  '.stl': ['stl-ascii', 'stl-binary'],
  '.pdf': ['pdf'],
  '.mp4': ['mp4'],
  '.jpg': ['jpeg'],
  '.jpeg': ['jpeg'],
  '.png': ['png'],
  '.webp': ['webp'],
  '.zip': ['zip'],
};

const SNIFFED_MIME: Record<string, string> = {
  dxf: 'application/dxf',
  svg: 'image/svg+xml',
  'stl-ascii': 'model/stl',
  'stl-binary': 'model/stl',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  zip: 'application/zip',
  json: 'application/json',
  mp4: 'video/mp4',
};

const EXTENSION_MIME: Record<string, string> = {
  '.dxf': 'application/dxf',
  '.svg': 'image/svg+xml',
  '.stl': 'model/stl',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.zip': 'application/zip',
  '.json': 'application/json',
};

/**
 * Derive the content-type to SERVE a stored file with — from the sniffed
 * bytes first (ground truth), falling back to the filename extension only
 * when the bytes are unrecognised and the extension is allowlisted.
 * The client-supplied stored `mime` is NEVER trusted: a lying mime (e.g.
 * text/html on an uploaded file) must never be served back.
 * Anything unrecognised gets application/octet-stream.
 */
export function derivedContentType(filename: string, bytes: Uint8Array): string {
  const sniffed = sniffBytes(bytes);
  if (sniffed !== 'unknown' && SNIFFED_MIME[sniffed]) return SNIFFED_MIME[sniffed];
  const i = filename.toLowerCase().lastIndexOf('.');
  const ext = i >= 0 ? filename.toLowerCase().slice(i) : '';
  return EXTENSION_MIME[ext] ?? 'application/octet-stream';
}

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------

function parsePointsAttr(attr: string): [number, number][] {
  const nums = attr.trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  return pts;
}

/** Minimal SVG path parser: M/m, L/l, H/h, V/v, Z/z only. Curves are skipped. */
function parsePathD(d: string): ParsedPolyline[] {
  const tokens = d.match(/[MmLlHhVvZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g);
  if (!tokens) return [];
  const out: ParsedPolyline[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let pts: [number, number][] = [];
  const flush = (closed: boolean) => {
    if (pts.length >= 2) out.push({ closed, points: pts });
    pts = [];
  };
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[MmLlHhVvZz]$/.test(t)) {
      cmd = t;
      i += 1;
      if (cmd === 'Z' || cmd === 'z') {
        flush(true);
        cx = sx;
        cy = sy;
      } else if (cmd === 'M' || cmd === 'm') {
        flush(false);
        const x = Number(tokens[i]);
        const y = Number(tokens[i + 1]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          cx = cmd === 'M' ? x : cx + x;
          cy = cmd === 'M' ? y : cy + y;
          sx = cx;
          sy = cy;
          pts.push([cx, cy]);
          cmd = cmd === 'M' ? 'L' : 'l';
          i += 2;
        }
      }
      continue;
    }
    const n = Number(t);
    if (!Number.isFinite(n)) {
      i += 1;
      continue;
    }
    if (cmd === 'L' || cmd === 'l') {
      const x = cmd === 'L' ? n : cx + n;
      const y = Number(tokens[i + 1]);
      if (Number.isFinite(y)) {
        cy = cmd === 'L' ? y : cy + y;
        cx = x;
        pts.push([cx, cy]);
        i += 2;
      } else i += 1;
    } else if (cmd === 'H' || cmd === 'h') {
      cx = cmd === 'H' ? n : cx + n;
      pts.push([cx, cy]);
      i += 1;
    } else if (cmd === 'V' || cmd === 'v') {
      cy = cmd === 'V' ? n : cy + n;
      pts.push([cx, cy]);
      i += 1;
    } else {
      i += 1; // numbers without a moveto/lineto command: ignore
    }
  }
  flush(false);
  return out;
}

export function parseSvg(text: string): ParsedVector {
  const polylines: ParsedPolyline[] = [];
  const counts: Record<string, number> = {};
  const tagRe = /<(polygon|polyline|path)\b([^>]*?)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(text)) !== null) {
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    if (tag === 'polygon' || tag === 'polyline') {
      const pm = /points\s*=\s*"([^"]*)"/i.exec(attrs) ?? /points\s*=\s*'([^']*)'/i.exec(attrs);
      if (!pm) continue;
      const pts = parsePointsAttr(pm[1]);
      if (pts.length >= 2) {
        polylines.push({ closed: tag === 'polygon', points: pts });
        counts[tag.toUpperCase()] = (counts[tag.toUpperCase()] ?? 0) + 1;
      }
    } else {
      const dm = /d\s*=\s*"([^"]*)"/i.exec(attrs) ?? /d\s*=\s*'([^']*)'/i.exec(attrs);
      if (!dm) continue;
      const parsed = parsePathD(dm[1]);
      for (const pl of parsed) {
        polylines.push(pl);
        counts.PATH = (counts.PATH ?? 0) + 1;
      }
    }
    if (polylines.length > 5000) throw new Error('SVG has too many shapes (over 5000).');
  }
  return { polylines, bounds: computeBounds(polylines), counts };
}

// ---------------------------------------------------------------------------
// STL — boundary of the projected triangles
// ---------------------------------------------------------------------------

export interface ParsedStl extends ParsedVector {
  triangles: number;
}

function stlBoundary(tris: [number, number, number][][]): ParsedPolyline[] {
  // Quantise XY so shared vertices match exactly.
  const key = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  const edgeCount = new Map<string, { a: [number, number]; b: [number, number] }>();
  for (const tri of tris) {
    const pts: [number, number][] = tri.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    for (let e = 0; e < 3; e++) {
      const a = pts[e];
      const b = pts[(e + 1) % 3];
      const ka = key(a[0], a[1]);
      const kb = key(b[0], b[1]);
      if (ka === kb) continue; // degenerate edge
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const prev = edgeCount.get(k);
      if (prev) edgeCount.delete(k); // seen twice = interior edge
      else edgeCount.set(k, { a, b });
    }
  }
  // Chain boundary edges into polylines.
  const byStart = new Map<string, { a: [number, number]; b: [number, number] }[]>();
  for (const edge of edgeCount.values()) {
    const k = key(edge.a[0], edge.a[1]);
    const list = byStart.get(k) ?? [];
    list.push(edge);
    byStart.set(k, list);
  }
  const used = new Set<string>();
  const out: ParsedPolyline[] = [];
  const edgeKey = (e: { a: [number, number]; b: [number, number] }) =>
    `${key(e.a[0], e.a[1])}|${key(e.b[0], e.b[1])}`;
  for (const first of edgeCount.values()) {
    const fk = edgeKey(first);
    if (used.has(fk)) continue;
    used.add(fk);
    const pts: [number, number][] = [first.a, first.b];
    let closed = false;
    let guard = 0;
    while (guard++ < 100_000) {
      const last = pts[pts.length - 1];
      if (last[0] === pts[0][0] && last[1] === pts[0][1]) {
        closed = true;
        pts.pop();
        break;
      }
      const nexts = byStart.get(key(last[0], last[1])) ?? [];
      const next = nexts.find((e) => !used.has(edgeKey(e)));
      if (!next) break;
      used.add(edgeKey(next));
      pts.push(next.b);
    }
    if (pts.length >= 2) out.push({ closed, points: pts });
  }
  return out;
}

export function parseStl(bytes: Uint8Array, kind: SniffedKind): ParsedStl {
  const tris: [number, number, number][][] = [];
  if (kind === 'stl-ascii') {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const vRe = /vertex\s+(-?\d*\.?\d+(?:e[-+]?\d+)?)\s+(-?\d*\.?\d+(?:e[-+]?\d+)?)\s+(-?\d*\.?\d+(?:e[-+]?\d+)?)/gi;
    let cur: [number, number, number][] = [];
    let m: RegExpExecArray | null;
    while ((m = vRe.exec(text)) !== null) {
      cur.push([Number(m[1]), Number(m[2]), Number(m[3])]);
      if (cur.length === 3) {
        tris.push([cur[0], cur[1], cur[2]]);
        cur = [];
      }
      if (tris.length > 500_000) throw new Error('STL has too many triangles (over 500,000).');
    }
  } else if (kind === 'stl-binary') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(80, true);
    if (count > 500_000) throw new Error('STL has too many triangles (over 500,000).');
    for (let t = 0; t < count; t++) {
      const off = 84 + t * 50;
      const tri: [number, number, number][] = [];
      for (let v = 0; v < 3; v++) {
        const vo = off + 12 + v * 12;
        tri.push([view.getFloat32(vo, true), view.getFloat32(vo + 4, true), view.getFloat32(vo + 8, true)]);
      }
      tris.push([tri[0], tri[1], tri[2]]);
    }
  } else {
    throw new Error('Not an STL file.');
  }
  if (tris.length === 0) throw new Error('STL contains no triangles.');
  const polylines = stlBoundary(tris);
  if (polylines.length === 0) throw new Error('STL has no outer boundary to store as 2D geometry.');
  return { polylines, bounds: computeBounds(polylines), counts: { TRIANGLE: tris.length }, triangles: tris.length };
}
