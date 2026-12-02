import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import { requireUser } from '../../../src/lib/auth';
import { logActivity } from '../../../src/lib/activity';

// DELETE /api/projects/:id — own projects only; Admin may delete any.
export async function onRequestDelete(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireUser(context.env, context.request);
  if ('response' in checked) return checked.response;
  const id = String(context.params.id ?? '');
  if (!id) return error('Not found.', 'পাওয়া যায়নি।', 404);

  const row = await context.env.DB.prepare('SELECT id, user_id, name FROM projects WHERE id = ?')
    .bind(id)
    .first<{ id: string; user_id: string; name: string }>();
  if (!row || (row.user_id !== checked.user.id && !checked.user.isAdmin)) {
    return error('Not found.', 'পাওয়া যায়নি।', 404);
  }
  await context.env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  await logActivity(context.env, checked.user.id, 'project.deleted', { projectId: id, name: row.name });
  return json({ ok: true, deleted: id });
}
