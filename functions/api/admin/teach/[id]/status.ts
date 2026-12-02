import type { Env } from '../../../../../src/lib/env';
import { error, json } from '../../../../../src/lib/env';
import { newId, readJsonBody, requireAdminUnlocked } from '../../../../../src/lib/auth';

// POST /api/admin/teach/:id/status — Admin + PIN-unlocked only.
// Body: { status: 'tried' | 'learned' } — advances a teaching material.
// Allowed transitions: pending -> tried, pending -> learned,
// tried -> learned. Anything else is rejected (400).
// When a material becomes 'learned', its skill is ALSO filed into the
// permanent skill library: the linked candidate knowledge row (created by
// POST /api/admin/teach, provenance 'admin:teach:<id>') is approved; if
// no linked row exists (e.g. a seeded material), an approved knowledge
// row is created instead.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const id = String(context.params.id ?? '');
  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const status = body.status;
  if (status !== 'tried' && status !== 'learned') {
    return error(
      "status must be 'tried' or 'learned'.",
      "status 'tried' বা 'learned' হতে হবে।",
      400,
    );
  }

  const material = await context.env.DB.prepare(
    'SELECT id, title, url, skill, status FROM teaching_materials WHERE id = ?',
  )
    .bind(id)
    .first<{ id: string; title: string; url: string | null; skill: string | null; status: string }>();
  if (!material) {
    return error('Teaching material not found.', 'শেখার উপাদানটি পাওয়া যায়নি।', 404);
  }
  const allowed: Record<string, string[]> = {
    pending: ['tried', 'learned'],
    tried: ['learned'],
    learned: [],
  };
  if (!allowed[material.status]?.includes(status)) {
    return error(
      `Cannot move from '${material.status}' to '${status}'.`,
      `'${material.status}' অবস্থা থেকে '${status}'-এ নেওয়া যাবে না।`,
      400,
    );
  }

  await context.env.DB.prepare('UPDATE teaching_materials SET status = ? WHERE id = ?')
    .bind(status, id)
    .run();

  let knowledge: { id: string; status: string } | null = null;
  if (status === 'learned') {
    const provenance = `admin:teach:${id}`;
    const linked = await context.env.DB.prepare(
      'SELECT id, status FROM knowledge WHERE provenance = ?',
    )
      .bind(provenance)
      .first<{ id: string; status: string }>();
    if (linked) {
      await context.env.DB.prepare(
        "UPDATE knowledge SET status = 'approved', updated_at = datetime('now') WHERE id = ?",
      )
        .bind(linked.id)
        .run();
      knowledge = { id: linked.id, status: 'approved' };
    } else {
      const knowledgeId = newId();
      const isVideo = material.url
        ? /youtube\.com|youtu\.be|vimeo\.com|video|embed/i.test(material.url)
        : false;
      await context.env.DB.prepare(
        `INSERT INTO knowledge (id, title, skill, source_type, source_url, source_title, status, provenance, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)`,
      )
        .bind(
          knowledgeId,
          material.title,
          material.skill,
          isVideo ? 'video' : 'guide',
          material.url,
          material.title,
          provenance,
          JSON.stringify({ teachingMaterialId: id, learnedBy: checked.user.displayName }),
          checked.user.id,
        )
        .run();
      knowledge = { id: knowledgeId, status: 'approved' };
    }
    await context.env.DB.prepare(
      'INSERT INTO activity (id, user_id, action, detail_json) VALUES (?, ?, ?, ?)',
    )
      .bind(
        newId(),
        checked.user.id,
        'learn.skill',
        JSON.stringify({ material: id, title: material.title, skill: material.skill, by: checked.user.displayName }),
      )
      .run();
  }

  return json({
    material: {
      id: material.id,
      title: material.title,
      url: material.url,
      skill: material.skill,
      status,
    },
    knowledge,
  });
}
