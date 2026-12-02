// Activity log helper (Phase 4). One row per meaningful action in the
// `activity` table. Best-effort by design: a logging failure must never
// break the request it describes, so errors are swallowed.
import type { Env } from './env';
import { newId } from './crypto';

export async function logActivity(
  env: Env,
  userId: string | null | undefined,
  action: string,
  detail?: unknown,
): Promise<void> {
  if (!userId) return;
  try {
    await env.DB.prepare(
      'INSERT INTO activity (id, user_id, action, detail_json) VALUES (?, ?, ?, ?)',
    )
      .bind(newId(), userId, action, detail === undefined ? null : JSON.stringify(detail))
      .run();
  } catch {
    // Logging is best-effort; never fail the caller's request.
  }
}
