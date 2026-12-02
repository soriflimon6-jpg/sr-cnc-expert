// Learning system for SR CNC EXPERT (Phase 3) — server-side only.
//
// Mirrors the Muse app's v9 learning behaviour:
//  - every catalog design has a learned measurements record (real bounds
//    and W:H ratio; units honestly 'unknown' — the source DXFs are
//    unitless, $INSUNITS = 0);
//  - every upload auto-learns: measurements/proportions are saved
//    permanently as approved knowledge + a learned_designs row + an
//    activity feed entry (no manual step);
//  - a small learned design can be generated from SHOWCASE + KABINET80
//    geometry (see buildLearnedDesign).
//
// No geometry is ever invented here: ratios come from stored bounds, and
// learned contours come from real stored polylines.

import type { Env } from './env';
import type { DesignGeometry, Polyline } from './geometry';
import { newId } from './crypto';

export interface DesignRow {
  id: string;
  name_bn?: string | null;
  name_en?: string | null;
  category: string;
  source_file?: string | null;
  bounds_json: string;
  entity_counts_json?: string | null;
  geometry_json?: string | null;
}

export interface LearnedRecord {
  designId: string;
  name: string;
  category: string;
  width: number;
  height: number;
  /** Width : height, 2 decimals (e.g. 0.91 means W:H = 0.91:1). */
  ratio: number;
  closed: number;
  open: number;
  /** Bounding-box area (width x height), 2 decimals, source units^2. */
  area: number;
  /** e.g. 'catalog:CNC_EXPERT_SHOWCASE.dxf' */
  provenance: string;
  /** Always 'unknown' — source DXFs are unitless. */
  units: 'unknown';
}

export interface CategoryRatio {
  category: string;
  /** Mean of the per-design W:H ratios, 2 decimals. */
  ratio: number;
  count: number;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** A polyline counts as closed when flagged closed, or when its first
 *  point equals its last point (geometrically closed). SHOWCASE has no
 *  flag-closed polylines at all, but 8 geometrically-closed ones. */
export function isClosedPolyline(p: Polyline): boolean {
  if (p.closed) return true;
  const pts = p.points;
  if (pts.length < 3) return false;
  const [fx, fy] = pts[0];
  const [lx, ly] = pts[pts.length - 1];
  return Math.abs(fx - lx) < 0.01 && Math.abs(fy - ly) < 0.01;
}

export function countClosedOpen(geometry: DesignGeometry): { closed: number; open: number } {
  // Flag-closed only — this matches designs.json / the seed knowledge
  // rows (e.g. SHOWCASE reports 0 closed). Geometrically-closed-but-
  // unflagged polylines are only treated as contours when BUILDING a
  // learned design (isClosedPolyline), where they are re-stored flagged.
  const closed = geometry.polylines.filter((p) => p.closed).length;
  return { closed, open: geometry.polylines.length - closed };
}

/**
 * Per-design learned record from a designs row. Bounds come from
 * bounds_json; closed/open counts come from the stored geometry when
 * available (geometry_json), otherwise from entity_counts_json's POLYLINE
 * total with closed/open unknown (reported as closed 0 / open = total
 * only when geometry is absent — callers that need exact counts should
 * pass geometry_json).
 */
export function learnedRecordForDesign(design: DesignRow): LearnedRecord {
  const bounds = JSON.parse(design.bounds_json) as [number, number, number, number];
  const width = round2(bounds[2] - bounds[0]);
  const height = round2(bounds[3] - bounds[1]);
  const ratio = height > 0 ? round2(width / height) : 0;
  let closed = 0;
  let open = 0;
  if (design.geometry_json) {
    try {
      const geometry = JSON.parse(design.geometry_json) as DesignGeometry;
      ({ closed, open } = countClosedOpen(geometry));
    } catch {
      // Corrupt geometry: fall through to the entity-count fallback.
    }
  }
  if (!design.geometry_json || (closed === 0 && open === 0)) {
    // Fallback: total polylines only (closed/open split unknown).
    try {
      const counts = JSON.parse(design.entity_counts_json ?? '{}') as Record<string, number>;
      open = typeof counts.POLYLINE === 'number' ? counts.POLYLINE : 0;
    } catch {
      open = 0;
    }
  }
  return {
    designId: design.id,
    name: design.name_en ?? design.name_bn ?? design.id,
    category: design.category,
    width,
    height,
    ratio,
    closed,
    open,
    area: round2(width * height),
    provenance: design.source_file ? `catalog:${design.source_file}` : `catalog:${design.id}`,
    units: 'unknown',
  };
}

/** Per-category mean W:H ratio (mean of the per-design ratios). */
export function categoryRatios(designs: DesignRow[]): CategoryRatio[] {
  const byCategory = new Map<string, number[]>();
  for (const d of designs) {
    const rec = learnedRecordForDesign(d);
    const list = byCategory.get(d.category) ?? [];
    list.push(rec.ratio);
    byCategory.set(d.category, list);
  }
  return [...byCategory.entries()]
    .map(([category, ratios]) => ({
      category,
      ratio: round2(ratios.reduce((a, b) => a + b, 0) / ratios.length),
      count: ratios.length,
    }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

// ---------------------------------------------------------------------------
// Auto-learning on upload (called by the Phase 4 upload endpoint)
// ---------------------------------------------------------------------------

export interface UploadGeometry {
  /** [minx, miny, maxx, maxy] in source units. */
  bounds: [number, number, number, number];
  closed: number;
  open: number;
}

export interface LearnFromUploadInput {
  userId: string;
  userName: string;
  designId: string;
  fileName: string;
  geometry: UploadGeometry;
}

export interface LearnFromUploadResult {
  knowledgeId: string;
  learnedDesignId: string;
  alreadyLearned: boolean;
  ratios: {
    width: number;
    height: number;
    ratio: number;
    closed: number;
    open: number;
    area: number;
    units: 'unknown';
  };
}

/** Deterministic row ids, so a re-learn of the same (design + file) is a
 *  no-op instead of a duplicate. File names are sanitised to [a-z0-9_-]. */
export function learnIdsForUpload(designId: string, fileName: string): {
  knowledgeId: string;
  learnedDesignId: string;
} {
  const safeFile = fileName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const safeDesign = designId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    knowledgeId: `k-learn-${safeDesign}-${safeFile}`,
    learnedDesignId: `ld-learn-${safeDesign}-${safeFile}`,
  };
}

/**
 * Auto-learning on ANY upload (Admin or user): saves the measurements /
 * proportions permanently as approved knowledge, records the learned
 * design, and writes a 'learn.upload' activity entry. Idempotent per
 * (designId + fileName): a second call returns the existing rows and
 * writes no duplicate activity.
 */
export async function learnFromUpload(
  env: Env,
  input: LearnFromUploadInput,
): Promise<LearnFromUploadResult> {
  const { userId, userName, designId, fileName, geometry } = input;
  const width = round2(geometry.bounds[2] - geometry.bounds[0]);
  const height = round2(geometry.bounds[3] - geometry.bounds[1]);
  const ratios = {
    width,
    height,
    ratio: height > 0 ? round2(width / height) : 0,
    closed: geometry.closed,
    open: geometry.open,
    area: round2(width * height),
    units: 'unknown' as const,
  };
  const { knowledgeId, learnedDesignId } = learnIdsForUpload(designId, fileName);

  const existing = await env.DB.prepare('SELECT id FROM knowledge WHERE id = ?')
    .bind(knowledgeId)
    .first<{ id: string }>();
  if (existing) {
    return { knowledgeId, learnedDesignId, alreadyLearned: true, ratios };
  }

  const provenance = `upload:${userName}:${fileName} → design ${designId}`;
  const notes = JSON.stringify({ ...ratios, designId, fileName, uploadedBy: userName });
  await env.DB.prepare(
    `INSERT INTO knowledge (id, title, skill, source_type, source_url, source_title, status, provenance, notes, created_by)
     VALUES (?, ?, ?, 'dxf', NULL, ?, 'approved', ?, ?, ?)`,
  )
    .bind(
      knowledgeId,
      `${fileName} — learned measurements`,
      `auto-learned measurements from ${fileName}: W:H ratio ${ratios.ratio}:1, ${ratios.closed} closed / ${ratios.open} open contours`,
      fileName,
      provenance,
      notes,
      userId,
    )
    .run();
  await env.DB.prepare(
    `INSERT INTO learned_designs (id, design_id, learned_from, ratios_json)
     VALUES (?, ?, ?, ?)`,
  )
    .bind(
      learnedDesignId,
      designId,
      `upload:${fileName} by ${userName}`,
      JSON.stringify({ ...ratios, fileName, uploadedBy: userName }),
    )
    .run();
  await env.DB.prepare(
    `INSERT INTO activity (id, user_id, action, detail_json) VALUES (?, ?, 'learn.upload', ?)`,
  )
    .bind(
      newId(),
      userId,
      JSON.stringify({ user: userName, file: fileName, design: designId, ratios }),
    )
    .run();

  return { knowledgeId, learnedDesignId, alreadyLearned: false, ratios };
}

// ---------------------------------------------------------------------------
// Learned small design (LEARNSMALL1) from SHOWCASE + KABINET80 geometry
// ---------------------------------------------------------------------------

export const LEARNSMALL_ID = 'LEARNSMALL1';
export const LEARNSMALL_LABEL = 'শেখা ধাঁচে বানানো নতুন ডিজাইন';
/** Target box the contours are fitted into (source units, aspect kept). */
export const LEARNSMALL_BOX = { width: 36, height: 38 };

/**
 * Fit polylines into a box, preserving aspect: uniform scale, translated
 * so the minimum corner sits at (0, 0), coordinates rounded to 2 decimals.
 * Returns the fitted polylines plus their real bounds.
 */
export function fitPolylinesIntoBox(
  polylines: Polyline[],
  boxWidth: number,
  boxHeight: number,
): { polylines: Polyline[]; bounds: [number, number, number, number] } {
  let minx = Infinity;
  let miny = Infinity;
  let maxx = -Infinity;
  let maxy = -Infinity;
  for (const p of polylines) {
    for (const [x, y] of p.points) {
      if (x < minx) minx = x;
      if (y < miny) miny = y;
      if (x > maxx) maxx = x;
      if (y > maxy) maxy = y;
    }
  }
  const w = maxx - minx;
  const h = maxy - miny;
  const scale = Math.min(boxWidth / w, boxHeight / h);
  const fitted = polylines.map((p) => ({
    closed: true,
    points: p.points.map(
      ([x, y]) => [round2((x - minx) * scale), round2((y - miny) * scale)] as [number, number],
    ),
  }));
  let nminx = Infinity;
  let nminy = Infinity;
  let nmaxx = -Infinity;
  let nmaxy = -Infinity;
  for (const p of fitted) {
    for (const [x, y] of p.points) {
      if (x < nminx) nminx = x;
      if (y < nminy) nminy = y;
      if (x > nmaxx) nmaxx = x;
      if (y > nmaxy) nmaxy = y;
    }
  }
  return { polylines: fitted, bounds: [nminx, nminy, nmaxx, nmaxy] };
}

export interface BuildLearnedDesignResult {
  designId: string;
  created: boolean;
  width: number;
  height: number;
  ratio: number;
  contours: number;
  sources: string[];
}

/**
 * Generate the small learned design from stored SHOWCASE geometry:
 * SHOWCASE's first 7 geometrically-closed polylines, fitted into a
 * 36x38 box (aspect preserved — the real outline is 22.74 x 38.00,
 * ratio 0.60:1, NOT 36x38 / 1.33:1; see scripts/learning_seed.py).
 * KABINET80 is named as a second source (its proportions inform the
 * learned style) and is used as a fallback if SHOWCASE ever has fewer
 * than 7 closed contours. The design is inserted PRIVATE, so the public
 * library stays at 18 until an Admin publishes it. Idempotent: if
 * LEARNSMALL1 already exists, it is returned unchanged.
 */
export async function buildLearnedDesign(env: Env): Promise<BuildLearnedDesignResult> {
  const existing = await env.DB.prepare(
    'SELECT id, bounds_json FROM designs WHERE id = ?',
  )
    .bind(LEARNSMALL_ID)
    .first<{ id: string; bounds_json: string }>();
  if (existing) {
    const b = JSON.parse(existing.bounds_json) as [number, number, number, number];
    const width = round2(b[2] - b[0]);
    const height = round2(b[3] - b[1]);
    return {
      designId: LEARNSMALL_ID,
      created: false,
      width,
      height,
      ratio: height > 0 ? round2(width / height) : 0,
      contours: 7,
      sources: ['SHOWCASE', 'KABINET80'],
    };
  }

  const loadClosed = async (designId: string): Promise<Polyline[]> => {
    const row = await env.DB.prepare('SELECT geometry_json FROM designs WHERE id = ?')
      .bind(designId)
      .first<{ geometry_json: string }>();
    if (!row) return [];
    const geometry = JSON.parse(row.geometry_json) as DesignGeometry;
    return geometry.polylines.filter(isClosedPolyline);
  };

  let contours = await loadClosed('showcase');
  if (contours.length < 7) {
    // Fallback: top up from KABINET80's closed contours (also real).
    contours = [...contours, ...(await loadClosed('kabinet80'))];
  }
  contours = contours.slice(0, 7);
  if (contours.length < 7) {
    throw new Error(`Only ${contours.length} closed contours found; need 7 for LEARNSMALL1.`);
  }

  const { polylines, bounds } = fitPolylinesIntoBox(contours, LEARNSMALL_BOX.width, LEARNSMALL_BOX.height);
  const width = round2(bounds[2] - bounds[0]);
  const height = round2(bounds[3] - bounds[1]);
  const ratio = height > 0 ? round2(width / height) : 0;
  const geometry: DesignGeometry = { slug: LEARNSMALL_ID, units: 'unknown', bounds, polylines };
  const ratios = {
    width,
    height,
    ratio,
    closed: 7,
    open: 0,
    area: round2(width * height),
    units: 'unknown',
    sources: ['SHOWCASE', 'KABINET80'],
    label: LEARNSMALL_LABEL,
  };

  await env.DB.prepare(
    `INSERT INTO designs (id, slug, name_bn, name_en, category, category_bn, category_en,
                          source_file, source_sha256, units, bounds_json, entity_counts_json,
                          geometry_json, visibility)
     VALUES (?, 'learnsmall1', 'শেখা ধাঁচে বানানো ছোট শোকেস', 'Small Showcase in a Learned Style',
             'showcase', 'শোকেস', 'Showcase', NULL, NULL, 'unknown', ?, ?, ?, 'private')`,
  )
    .bind(LEARNSMALL_ID, JSON.stringify(bounds), JSON.stringify({ POLYLINE: 7 }), JSON.stringify(geometry))
    .run();
  await env.DB.prepare(
    `INSERT INTO learned_designs (id, design_id, learned_from, ratios_json)
     VALUES ('ld-learnsmall1', ?, 'SHOWCASE + KABINET80', ?)`,
  )
    .bind(LEARNSMALL_ID, JSON.stringify(ratios))
    .run();

  return { designId: LEARNSMALL_ID, created: true, width, height, ratio, contours: 7, sources: ['SHOWCASE', 'KABINET80'] };
}
