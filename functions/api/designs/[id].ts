import type { Env } from '../../../src/lib/env';
import { json, error, roundBounds } from '../../../src/lib/env';
import { parseGeometry, countClosed } from '../../../src/lib/geometry';
import { getSession } from '../../../src/lib/auth';

// GET /api/designs/:id — one design, including its real stored geometry.
// Public designs: anyone. Private designs: signed-in Admin ONLY — guests
// and non-admin users get the same 404 as an unknown id (existence is
// never leaked). Ids may contain uppercase (e.g. LEARNSMALL1).
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const id = String(context.params.id ?? '');
  if (!/^[a-zA-Z0-9_]+$/.test(id)) {
    return error('Invalid design id.', 'ভুল ডিজাইন আইডি।', 400);
  }
  const row = await context.env.DB.prepare(
    `SELECT id, slug, name_bn, name_en, category, category_bn, category_en,
            source_file, source_sha256, units, bounds_json, entity_counts_json,
            geometry_json, visibility, created_at
     FROM designs WHERE id = ?`,
  )
    .bind(id)
    .first();
  if (!row) {
    return error('Design not found.', 'ডিজাইনটি পাওয়া যায়নি।', 404);
  }
  if (row.visibility !== 'public') {
    const user = await getSession(context.env, context.request);
    if (!user || !user.isAdmin) {
      // Same 404 as unknown id — do not leak that a private design exists.
      return error('Design not found.', 'ডিজাইনটি পাওয়া যায়নি।', 404);
    }
  }
  let geometry;
  try {
    geometry = parseGeometry(String(row.geometry_json));
  } catch {
    return error('Stored geometry is corrupt.', 'সংরক্ষিত জ্যামিতি নষ্ট হয়েছে।', 500);
  }
  return json({
    id: row.id,
    slug: row.slug,
    name_bn: row.name_bn,
    name_en: row.name_en,
    category: row.category,
    category_bn: row.category_bn,
    category_en: row.category_en,
    source_file: row.source_file,
    source_sha256: String(row.source_sha256).slice(0, 12),
    units: row.units,
    bounds: roundBounds(JSON.parse(String(row.bounds_json))),
    entity_counts: JSON.parse(String(row.entity_counts_json)),
    polylines: geometry.polylines.length,
    closed_polylines: countClosed(geometry),
    open_polylines: geometry.polylines.length - countClosed(geometry),
    preview_svg: `/previews/${row.slug}.svg`,
    preview_png: `/previews/CNC_EXPERT_${String(row.slug).toUpperCase()}.png`,
    geometry,
    created_at: row.created_at,
  });
}
