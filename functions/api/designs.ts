import type { Env } from '../../src/lib/env';
import { json, error, roundBounds } from '../../src/lib/env';

const LIST_COLUMNS =
  'id, slug, name_bn, name_en, category, category_bn, category_en, source_file, units, bounds_json, entity_counts_json, visibility, created_at';

// GET /api/designs — public library list (public designs only).
// ?category=almari — exact category match (validated).
// ?q= / ?search= — case-insensitive substring search over name_bn,
//   name_en and category. The term is bound as a parameter (LIKE ? with
//   % wildcards added to the bound value) — user input is never
//   interpolated into the SQL string.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const url = new URL(context.request.url);
  const category = url.searchParams.get('category');
  const q = (url.searchParams.get('q') ?? url.searchParams.get('search') ?? '').trim();
  if (category && !/^[a-z_]+$/.test(category)) {
    return error('Invalid category.', 'ভুল ক্যাটাগরি।', 400);
  }
  if (q.length > 100) {
    return error('Search term is too long.', 'খোঁজার শব্দটি অনেক লম্বা।', 400);
  }
  const where: string[] = [`visibility = 'public'`];
  const binds: unknown[] = [];
  if (category) {
    where.push('category = ?');
    binds.push(category);
  }
  if (q) {
    // Escape LIKE wildcards in the term so % / _ in it are literal.
    const term = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(`(name_bn LIKE ? ESCAPE '\\' OR name_en LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')`);
    binds.push(term, term, term);
  }
  const stmt = context.env.DB.prepare(
    `SELECT ${LIST_COLUMNS} FROM designs WHERE ${where.join(' AND ')} ORDER BY category, name_en`,
  ).bind(...binds);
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
