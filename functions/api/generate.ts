import type { Env } from '../../src/lib/env';
import { error, json } from '../../src/lib/env';
import { readJsonBody, requireUser } from '../../src/lib/auth';
import { CATEGORIES, insertDesignRow, isValidCategory, newDesignId } from '../../src/lib/catalog';
import { logActivity } from '../../src/lib/activity';
import type { Polyline } from '../../src/lib/geometry';

// POST /api/generate — build a REAL design from measurements or from a
// learned style (signed-in users). Everything stored is a private designs
// row, so it shows up in the Admin publish queue, never in the public
// library until the Admin publishes it.
//
// mode 'measurement': W×H in the given unit -> outer rectangle + inner
//   border contour + a simple centre motif rectangle, all closed polylines
//   in source units. provenance 'measurement', parent_id null.
// mode 'learned-style': the source design's stored geometry, scaled by
//   (targetW/sourceW, targetH/sourceH) around the source bounds origin.
//   Source ratios are read from learned_designs when the Phase 3 learning
//   records exist; the transform itself always uses the stored bounds, so
//   the result is real geometry either way. If sourceDesignId is missing,
//   the first public design of the category is used. provenance
//   'learned-style', parent_id = source design.
// mode 'photo': NOT implemented — 400 with an honest Bengali message.
//   Geometry is never faked from a photo.
type Mode = 'measurement' | 'learned-style' | 'photo';

const MAX_DIM = 100_000;

function rect(x0: number, y0: number, x1: number, y1: number): Polyline {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return {
    closed: true,
    points: [
      [r(x0), r(y0)],
      [r(x1), r(y0)],
      [r(x1), r(y1)],
      [r(x0), r(y1)],
    ],
  };
}

export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;
  const { env } = context;
  const user = checked.user;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const mode = String(body.mode ?? '') as Mode;
  if (mode === 'photo') {
    return error(
      'Photo-to-design is not available yet.',
      'ছবি থেকে ডিজাইন এখনো আসেনি — মাপ দিয়ে বা শেখা ধাঁচে বানান।',
      400,
    );
  }
  if (mode !== 'measurement' && mode !== 'learned-style') {
    return error("mode must be measurement, learned-style or photo.", 'ধরন measurement, learned-style বা photo হতে হবে।', 400);
  }

  const width = Number(body.width);
  const height = Number(body.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return error('Width and height are required.', 'প্রস্থ ও উচ্চতা দিতে হবে।', 400);
  }
  if (width > MAX_DIM || height > MAX_DIM) {
    return error('Dimensions are too large.', 'মাপ অনেক বড়।', 400);
  }
  const unit = String(body.unit ?? 'unknown');
  if (!['mm', 'inch', 'unknown'].includes(unit)) {
    return error('unit must be mm, inch or unknown.', 'একক mm, inch বা unknown হতে হবে।', 400);
  }
  const categoryRaw = String(body.category ?? 'khat');
  const category = isValidCategory(categoryRaw) ? categoryRaw : 'khat';
  const cat = CATEGORIES[category];
  const thicknessRaw = Number(body.thickness ?? '');
  const thickness = Number.isFinite(thicknessRaw) && thicknessRaw > 0 ? Math.min(100, thicknessRaw) : null;

  const designId = newDesignId();
  const r3 = (n: number) => Math.round(n * 1000) / 1000;

  if (mode === 'measurement') {
    const inset = Math.max(1, Math.min(width, height) * 0.05);
    const polylines: Polyline[] = [
      rect(0, 0, width, height),
      rect(inset, inset, width - inset, height - inset),
      rect(width * 0.3, height * 0.3, width * 0.7, height * 0.7),
    ];
    const bounds: [number, number, number, number] = [0, 0, r3(width), r3(height)];
    const geometry = { slug: designId, units: unit, bounds, polylines };
    await insertDesignRow(env, {
      id: designId,
      nameBn: `মাপে বানানো ${cat.bn} ${r3(width)}×${r3(height)}`,
      nameEn: `Measured ${cat.en} ${r3(width)}x${r3(height)}`,
      category,
      sourceFile: null,
      sourceSha256: null,
      units: unit,
      bounds,
      entityCounts: { POLYLINE: 3 },
      geometryJson: JSON.stringify(geometry),
      thickness,
      provenance: 'measurement',
    });
    await logActivity(env, user.id, 'design.generated', {
      designId,
      mode: 'measurement',
      width,
      height,
      unit,
      category,
    });
    return json(
      {
        ok: true,
        design: { id: designId, bounds, units: unit, visibility: 'private', category, provenance: 'measurement' },
        polylines: polylines.length,
        closedPolylines: polylines.length,
        geometry,
      },
      201,
    );
  }

  // ---- learned-style -------------------------------------------------------
  let sourceId = body.sourceDesignId === undefined || body.sourceDesignId === null ? null : String(body.sourceDesignId);
  let sourceRow: { id: string; geometry_json: string; bounds_json: string } | null = null;
  if (sourceId) {
    sourceRow = await env.DB.prepare('SELECT id, geometry_json, bounds_json FROM designs WHERE id = ?')
      .bind(sourceId)
      .first<{ id: string; geometry_json: string; bounds_json: string }>();
    if (!sourceRow) {
      return error('Source design not found.', 'মূল ডিজাইনটি পাওয়া যায়নি।', 404);
    }
    // Private source designs are usable only by their owner or the Admin.
    const visible = await env.DB.prepare(
      `SELECT 1 FROM designs d WHERE d.id = ? AND (
         d.visibility = 'public'
         OR EXISTS (SELECT 1 FROM user_files uf WHERE uf.design_id = d.id AND uf.user_id = ?)
       )`,
    )
      .bind(sourceId, user.id)
      .first();
    if (!visible && !user.isAdmin) {
      return error('That source design is not available to you.', 'মূল ডিজাইনটি আপনার জন্য নয়।', 403);
    }
  } else {
    sourceRow = await env.DB.prepare(
      `SELECT id, geometry_json, bounds_json FROM designs
        WHERE visibility = 'public' AND category = ? ORDER BY created_at ASC, id ASC LIMIT 1`,
    )
      .bind(category)
      .first<{ id: string; geometry_json: string; bounds_json: string }>();
    if (!sourceRow) {
      return error(
        'No learned design exists for this category yet.',
        'এই ক্যাটাগরিতে এখনো কোনো শেখা ডিজাইন নেই।',
        400,
      );
    }
    sourceId = sourceRow.id;
  }

  // Learned ratios, when Phase 3 has recorded them for this design.
  let learnedRatio: { width?: number; height?: number } | null = null;
  try {
    const learned = await env.DB.prepare(
      'SELECT ratios_json FROM learned_designs WHERE design_id = ? ORDER BY created_at DESC LIMIT 1',
    )
      .bind(sourceId)
      .first<{ ratios_json: string }>();
    if (learned?.ratios_json) {
      const parsed = JSON.parse(learned.ratios_json) as Record<string, unknown>;
      const w = typeof parsed.width === 'number' ? parsed.width : undefined;
      const h = typeof parsed.height === 'number' ? parsed.height : undefined;
      if (w !== undefined || h !== undefined) learnedRatio = { width: w, height: h };
    }
  } catch {
    // learned_designs may be empty; bounds scaling below still works.
  }

  let sourceGeometry: { polylines: Polyline[] };
  let sourceBounds: [number, number, number, number];
  try {
    sourceGeometry = JSON.parse(sourceRow.geometry_json) as { polylines: Polyline[] };
    sourceBounds = JSON.parse(sourceRow.bounds_json) as [number, number, number, number];
    if (!Array.isArray(sourceGeometry.polylines) || sourceGeometry.polylines.length === 0) {
      throw new Error('empty geometry');
    }
  } catch {
    return error('Source design geometry is corrupt.', 'মূল ডিজাইনের জ্যামিতি নষ্ট হয়েছে।', 500);
  }
  const srcW = sourceBounds[2] - sourceBounds[0];
  const srcH = sourceBounds[3] - sourceBounds[1];
  if (srcW <= 0 || srcH <= 0) {
    return error('Source design has no size to scale from.', 'মূল ডিজাইনের মাপ পাওয়া যায়নি।', 400);
  }
  const sx = width / srcW;
  const sy = height / srcH;
  const polylines: Polyline[] = sourceGeometry.polylines.map((pl) => ({
    closed: pl.closed,
    points: pl.points.map(([x, y]) => [r3((x - sourceBounds[0]) * sx), r3((y - sourceBounds[1]) * sy)] as [number, number]),
  }));
  const bounds: [number, number, number, number] = [0, 0, r3(width), r3(height)];
  const geometry = { slug: designId, units: unit, bounds, polylines };
  const closedCount = polylines.filter((p) => p.closed).length;
  await insertDesignRow(env, {
    id: designId,
    nameBn: `শেখা ধাঁচে ${cat.bn} ${r3(width)}×${r3(height)}`,
    nameEn: `Learned-style ${cat.en} ${r3(width)}x${r3(height)}`,
    category,
    sourceFile: null,
    sourceSha256: null,
    units: unit,
    bounds,
    entityCounts: { POLYLINE: polylines.length },
    geometryJson: JSON.stringify(geometry),
    parentId: sourceId,
    thickness,
    provenance: 'learned-style',
  });
  await logActivity(env, user.id, 'design.generated', {
    designId,
    mode: 'learned-style',
    sourceDesignId: sourceId,
    width,
    height,
    unit,
    category,
    scaleX: r3(sx),
    scaleY: r3(sy),
    learnedRatio,
  });
  return json(
    {
      ok: true,
      design: {
        id: designId,
        bounds,
        units: unit,
        visibility: 'private',
        category,
        provenance: 'learned-style',
        parentId: sourceId,
      },
      polylines: polylines.length,
      closedPolylines: closedCount,
      scale: { x: r3(sx), y: r3(sy) },
      learnedRatio,
      // Full geometry is returned only for small results; learned-style
      // sources can have thousands of polylines.
      geometry: polylines.length <= 10 ? geometry : undefined,
    },
    201,
  );
}
