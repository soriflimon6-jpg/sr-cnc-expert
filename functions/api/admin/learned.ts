import type { Env } from '../../../src/lib/env';
import { json, roundBounds } from '../../../src/lib/env';
import { requireAdminUnlocked } from '../../../src/lib/auth';

// GET /api/admin/learned — Admin + PIN-unlocked only.
// Full list of learned designs + knowledge rows, INCLUDING private ones,
// each with visibility + publish state. Learned designs include their
// full stored geometry (this is the Admin route for viewing a private
// learned design such as LEARNSMALL1 — the public detail endpoint only
// serves public designs).
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const { results: learnedRows } = await context.env.DB.prepare(
    `SELECT ld.id AS learnedId, ld.design_id AS designId, ld.learned_from AS learnedFrom,
            ld.ratios_json AS ratiosJson, ld.created_at AS learnedAt,
            d.name_bn AS nameBn, d.name_en AS nameEn, d.category, d.visibility,
            d.bounds_json AS boundsJson, d.entity_counts_json AS entityCountsJson,
            d.geometry_json AS geometryJson
     FROM learned_designs ld JOIN designs d ON d.id = ld.design_id
     ORDER BY ld.created_at DESC, ld.id ASC`,
  ).all();

  const learned = (learnedRows ?? []).map((r: Record<string, unknown>) => {
    let ratios = null;
    let geometry = null;
    let bounds = null;
    let entityCounts = null;
    try { ratios = JSON.parse(String(r.ratiosJson)); } catch { /* keep null */ }
    try { geometry = JSON.parse(String(r.geometryJson)); } catch { /* keep null */ }
    try { bounds = roundBounds(JSON.parse(String(r.boundsJson))); } catch { /* keep null */ }
    try { entityCounts = JSON.parse(String(r.entityCountsJson)); } catch { /* keep null */ }
    return {
      learnedId: r.learnedId,
      designId: r.designId,
      nameBn: r.nameBn,
      nameEn: r.nameEn,
      category: r.category,
      visibility: r.visibility,
      published: r.visibility === 'public',
      learnedFrom: r.learnedFrom,
      ratios,
      bounds,
      entityCounts,
      geometry,
      learnedAt: r.learnedAt,
    };
  });

  const { results: knowledgeRows } = await context.env.DB.prepare(
    `SELECT k.id, k.title, k.skill, k.source_type AS sourceType, k.source_url AS sourceUrl,
            k.source_title AS sourceTitle, k.status, k.provenance, k.notes,
            k.created_by AS createdBy, k.created_at AS createdAt,
            u.display_name AS createdByName
     FROM knowledge k LEFT JOIN users u ON u.id = k.created_by
     ORDER BY k.created_at DESC, k.id ASC`,
  ).all();

  const knowledge = (knowledgeRows ?? []).map((r: Record<string, unknown>) => {
    let notes = null;
    try { notes = r.notes ? JSON.parse(String(r.notes)) : null; } catch { notes = String(r.notes); }
    return {
      id: r.id,
      title: r.title,
      skill: r.skill,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      sourceTitle: r.sourceTitle,
      status: r.status,
      provenance: r.provenance,
      notes,
      createdBy: r.createdBy,
      createdByName: r.createdByName,
      createdAt: r.createdAt,
    };
  });

  return json({ learned, knowledge });
}
