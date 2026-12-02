import type { Env } from '../../../src/lib/env';
import { json, roundBounds } from '../../../src/lib/env';
import { requireAdminUnlocked } from '../../../src/lib/auth';

// GET /api/admin/designs — Admin + PIN-unlocked only. The publish review
// queue source: private designs (uploads + generated) waiting for the Admin.
// ?visibility=private (default) | public | all
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const url = new URL(context.request.url);
  const visibility = url.searchParams.get('visibility') ?? 'private';
  const where =
    visibility === 'all'
      ? ''
      : visibility === 'public'
        ? `WHERE visibility = 'public'`
        : `WHERE visibility = 'private'`;
  const { results } = await context.env.DB.prepare(
    `SELECT id, slug, name_bn, name_en, category, category_bn, category_en,
            source_file, units, bounds_json, entity_counts_json, visibility,
            provenance, parent_id, created_at
     FROM designs ${where} ORDER BY created_at DESC, id DESC LIMIT 200`,
  ).all();
  const designs = (results ?? []).map((r: Record<string, unknown>) => ({
    id: r.id,
    slug: r.slug,
    name_bn: r.name_bn,
    name_en: r.name_en,
    category: r.category,
    category_bn: r.category_bn,
    category_en: r.category_en,
    source_file: r.source_file,
    units: r.units,
    bounds: roundBounds(JSON.parse(String(r.bounds_json))),
    entity_counts: JSON.parse(String(r.entity_counts_json)),
    visibility: r.visibility,
    provenance: r.provenance,
    parentId: r.parent_id,
    createdAt: r.created_at,
  }));
  return json({ count: designs.length, designs });
}
