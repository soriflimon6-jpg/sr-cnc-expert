import type { Env } from '../../../src/lib/env';
import { json } from '../../../src/lib/env';
import { categoryRatios, learnedRecordForDesign, type DesignRow } from '../../../src/lib/learn';

// GET /api/learn/ratios — public reference data for the new-design form.
// { perDesign: [{ designId, name, category, width, height, ratio, closed,
//                 open, area, provenance, units }], categoryRatios:
//   [{ category, ratio, count }] }
// Public designs only (the private learned design is not listed). No
// geometry payloads are returned; geometry is only read server-side to
// count closed/open contours.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const { results } = await context.env.DB.prepare(
    `SELECT id, name_bn, name_en, category, source_file, bounds_json,
            entity_counts_json, geometry_json
     FROM designs WHERE visibility = 'public' ORDER BY category, name_en`,
  ).all();
  const rows = (results ?? []) as unknown as DesignRow[];
  const perDesign = rows.map((r) => learnedRecordForDesign(r));
  return json({ perDesign, categoryRatios: categoryRatios(rows) });
}
