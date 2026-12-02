import type { Env } from '../../../../../src/lib/env';
import { error, json } from '../../../../../src/lib/env';
import { requireAdminUnlocked } from '../../../../../src/lib/auth';
import { logActivity } from '../../../../../src/lib/activity';

// POST /api/admin/designs/:id/publish — Admin + PIN-unlocked only.
// Makes a private design (upload / generated) public. Learned designs use
// the Phase 3 endpoint POST /api/admin/learned/:id/publish instead.
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;
  const id = String(context.params.id ?? '');
  if (!id) return error('Not found.', 'পাওয়া যায়নি।', 404);

  const row = await context.env.DB.prepare('SELECT id, visibility FROM designs WHERE id = ?')
    .bind(id)
    .first<{ id: string; visibility: string }>();
  if (!row) {
    return error('Design not found.', 'ডিজাইনটি পাওয়া যায়নি।', 404);
  }
  if (row.visibility === 'public') {
    return json({ ok: true, design: { id, visibility: 'public' }, alreadyPublic: true });
  }
  await context.env.DB.prepare(`UPDATE designs SET visibility = 'public', updated_at = datetime('now') WHERE id = ?`)
    .bind(id)
    .run();
  await logActivity(context.env, checked.user.id, 'design.published', { designId: id });
  return json({ ok: true, design: { id, visibility: 'public' } });
}
