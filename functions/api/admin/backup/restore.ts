import type { Env } from '../../../../src/lib/env';
import { error, json } from '../../../../src/lib/env';
import { requireAdminUnlocked } from '../../../../src/lib/auth';
import { restoreBackup } from '../../../../src/lib/backup';
import { logActivity } from '../../../../src/lib/activity';

// POST /api/admin/backup/restore — Admin + PIN-unlocked only.
// Accepts a JSON body { tables: {...} } OR a multipart upload with a
// 'file' field containing the backup JSON. Restores rows idempotently
// (INSERT OR REPLACE); password/PIN hashes are never restored (they are
// stripped even if a hand-edited dump contains them).
export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;

  let dump: unknown = null;
  const contentType = context.request.headers.get('content-type') ?? '';
  try {
    if (contentType.includes('multipart/form-data')) {
      const form = await context.request.formData();
      const file = form.get('file');
      if (file && typeof file === 'object' && typeof (file as File).text === 'function') {
        dump = JSON.parse(await (file as File).text());
      }
    } else {
      dump = await context.request.json();
    }
  } catch {
    return error('Backup must be valid JSON.', 'ব্যাকআপ JSON ঠিক নয়।', 400);
  }
  if (!dump) {
    return error('No backup data provided.', 'ব্যাকআপের তথ্য দেওয়া হয়নি।', 400);
  }

  let result;
  try {
    result = await restoreBackup(context.env, dump);
  } catch (e) {
    return error(
      `Backup restore failed: ${e instanceof Error ? e.message : 'invalid backup'}`,
      'ব্যাকআপ পুনরুদ্ধার করা যায়নি — ফাইলের গঠন ঠিক নয়।',
      400,
    );
  }
  await logActivity(context.env, checked.user.id, 'backup.restored', { counts: result.counts });
  return json({
    ok: true,
    counts: result.counts,
    skippedTables: result.skippedTables,
    strippedSecrets: result.strippedSecrets,
    restoredFiles: result.restoredFiles,
    skippedFiles: result.skippedFiles,
  });
}
