import type { Env } from '../../../src/lib/env';
import { json } from '../../../src/lib/env';
import { publicUser, requireAdminUnlocked } from '../../../src/lib/auth';

// GET /api/admin/users — Admin + PIN-unlocked only (see src/lib/auth.ts).
// Returns the full user list (id, displayName, username, email, phone,
// isAdmin, createdAt) plus totals. Password hashes are NEVER returned.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const { results } = await context.env.DB.prepare(
    `SELECT id, email, username, display_name, phone, password_hash, is_admin, created_at
     FROM users ORDER BY created_at ASC, id ASC`,
  ).all();
  const users = (results ?? []).map((row) => publicUser(row as never));
  const admins = users.filter((u) => u.isAdmin).length;
  return json({ total: users.length, admins, users });
}
