import type { Env } from '../../src/lib/env';
import { json } from '../../src/lib/env';

// GET /api/categories — the 7 furniture categories with public design counts.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const { results } = await context.env.DB.prepare(
    `SELECT category, category_bn, category_en, COUNT(*) AS count
     FROM designs WHERE visibility = 'public'
     GROUP BY category, category_bn, category_en ORDER BY category`,
  ).all();
  return json({ count: (results ?? []).length, categories: results ?? [] });
}
