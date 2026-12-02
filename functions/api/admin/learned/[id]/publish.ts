import type { Env } from '../../../../../src/lib/env';
import { error, json } from '../../../../../src/lib/env';
import { newId, readJsonBody, requireAdminUnlocked } from '../../../../../src/lib/auth';

// POST /api/admin/learned/:id/publish — Admin + PIN-unlocked only.
// Body: { visibility: 'public' | 'private' } — publishes a private design
// (e.g. LEARNSMALL1) or unpublishes a public one. Logs activity
// 'design.published' / 'design.unpublished'. 404 for an unknown design,
// 400 for a bad visibility value.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const id = String(context.params.id ?? '');
  if (!/^[A-Za-z0-9_]+$/.test(id)) {
    return error('Invalid design id.', 'ভুল ডিজাইন আইডি।', 400);
  }
  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }
  const visibility = body.visibility;
  if (visibility !== 'public' && visibility !== 'private') {
    return error(
      "visibility must be 'public' or 'private'.",
      "visibility 'public' বা 'private' হতে হবে।",
      400,
    );
  }

  const row = await context.env.DB.prepare('SELECT id, visibility FROM designs WHERE id = ?')
    .bind(id)
    .first<{ id: string; visibility: string }>();
  if (!row) {
    return error('Design not found.', 'ডিজাইনটি পাওয়া যায়নি।', 404);
  }
  if (row.visibility === visibility) {
    return json({ designId: id, visibility, changed: false });
  }

  await context.env.DB.prepare(
    "UPDATE designs SET visibility = ?, updated_at = datetime('now') WHERE id = ?",
  )
    .bind(visibility, id)
    .run();
  const action = visibility === 'public' ? 'design.published' : 'design.unpublished';
  await context.env.DB.prepare(
    'INSERT INTO activity (id, user_id, action, detail_json) VALUES (?, ?, ?, ?)',
  )
    .bind(newId(), checked.user.id, action, JSON.stringify({ design: id, visibility, by: checked.user.displayName }))
    .run();

  return json({ designId: id, visibility, changed: true });
}
