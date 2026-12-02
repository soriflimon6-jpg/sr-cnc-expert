import type { Env } from '../../src/lib/env';
import { json, error, roundBounds } from '../../src/lib/env';

const LIST_COLUMNS =
  'id, slug, name_bn, name_en, category, category_bn, category_en, source_file, units, bounds_json, entity_counts_json, visibility, created_at';

// GET /api/designs — public library list (public designs only). ?category=almari
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const url = new URL(context.request.url);
  const category = url.searchParams.get('category');
  let stmt;
  if (category) {
    if (!/^[a-z_]+$/.test(category)) {
      return error('Invalid category.', 'ভুল ক্যাটাগরি।', 400);
    }
    stmt = context.env.DB.prepare(
      `SELECT ${LIST_COLUMNS} FROM designs WHERE visibility = 'public' AND category = ? ORDER BY name_en`,
    ).bind(category);
  } else {
    stmt = context.env.DB.prepare(
      `SELECT ${LIST_COLUMNS} FROM designs WHERE visibility = 'public' ORDER BY category, name_en`,
    );
  }
  const { results } = await stmt.all();
  const designs = (results ?? []).map((r: Record<string, unknown>) => ({
    ...r,
    bounds: roundBounds(JSON.parse(String(r.bounds_json))),
    entity_counts: JSON.parse(String(r.entity_counts_json)),
    preview_svg: `/previews/${r.slug}.svg`,
    preview_png: `/previews/CNC_EXPERT_${String(r.slug).toUpperCase()}.png`,
    bounds_json: undefined,
    entity_counts_json: undefined,
  }));
  return json({ count: designs.length, designs });
}
