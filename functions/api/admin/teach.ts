import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { newId, readJsonBody, requireAdminUnlocked } from '../../../src/lib/auth';

// POST /api/admin/teach — Admin + PIN-unlocked only.
// Body: { title, url, skill } — adds a video/guide link to the Admin-only
// teaching library (status 'pending') AND files a candidate knowledge row
// (status 'candidate') for the same skill, so the software's learning
// starts from what the Admin wrote. source_type is 'video' for video URLs
// (YouTube/Vimeo/embed) and 'guide' otherwise. Returns both created rows.
//
// Honest limit (also shown on the teach page): automatic video analysis
// is NOT implemented yet — the skill description the Admin writes is the
// basis of what the software learns for now.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  const skill = typeof body.skill === 'string' ? body.skill.trim() : '';
  if (!title) {
    return error('Title is required.', 'শিরোনাম দিতে হবে।', 400);
  }
  if (title.length > 200 || url.length > 500 || skill.length > 1000) {
    return error('A field is too long.', 'কোনো একটি ঘর অনেক বড় হয়ে গেছে।', 400);
  }
  if (url && !/^https?:\/\/.+/i.test(url)) {
    return error('URL must start with http:// or https://.', 'লিংক http:// বা https:// দিয়ে শুরু হতে হবে।', 400);
  }

  const isVideo = /youtube\.com|youtu\.be|vimeo\.com|video|embed/i.test(url);
  const sourceType = isVideo ? 'video' : 'guide';
  const materialId = newId();
  const knowledgeId = newId();

  await context.env.DB.prepare(
    'INSERT INTO teaching_materials (id, title, url, skill, status, created_by) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(materialId, title, url || null, skill || null, 'pending', checked.user.id)
    .run();
  await context.env.DB.prepare(
    `INSERT INTO knowledge (id, title, skill, source_type, source_url, source_title, status, provenance, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 'candidate', ?, ?, ?)`,
  )
    .bind(
      knowledgeId,
      title,
      skill || null,
      sourceType,
      url || null,
      title,
      `admin:teach:${materialId}`,
      JSON.stringify({ teachingMaterialId: materialId, addedBy: checked.user.displayName }),
      checked.user.id,
    )
    .run();

  return json(
    {
      material: { id: materialId, title, url: url || null, skill: skill || null, status: 'pending' },
      knowledge: { id: knowledgeId, title, skill: skill || null, sourceType, status: 'candidate' },
    },
    201,
  );
}
