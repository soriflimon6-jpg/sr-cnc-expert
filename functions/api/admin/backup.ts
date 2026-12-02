import type { Env } from '../../../src/lib/env';
import { json } from '../../../src/lib/env';
import { requireAdminUnlocked } from '../../../src/lib/auth';
import { exportBackup } from '../../../src/lib/backup';
import { logActivity } from '../../../src/lib/activity';

// GET /api/admin/backup — Admin + PIN-unlocked only.
// Full JSON dump as a download. NEVER contains password_hash or
// admin_pin_hash. user_files metadata is in `tables`; file contents are
// in `files` (base64, 5 MB per file / 25 MB total guards) and files over
// the guards are listed in `excludedFiles` — see src/lib/backup.ts.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  const dump = await exportBackup(context.env);
  await logActivity(context.env, checked.user.id, 'backup.exported', {
    exportedAt: dump.exportedAt,
    tables: Object.fromEntries(Object.entries(dump.tables).map(([k, v]) => [k, v.length])),
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(dump, null, 2), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="sr-cnc-expert-backup-${stamp}.json"`,
      'cache-control': 'no-store',
    },
  });
}
