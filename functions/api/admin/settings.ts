import type { Env } from '../../../src/lib/env';
import { error, json } from '../../../src/lib/env';
import {
  EMAIL_RE,
  getAdminAllowlist,
  normalizeIdentifier,
  readJsonBody,
  requireAdminUnlocked,
  setSetting,
} from '../../../src/lib/auth';

// /api/admin/settings — Admin + PIN-unlocked only (see src/lib/auth.ts).
// The Admin PIN hash and user passwords are never returned here.
//
// GET  -> { adminEmail, adminUsername, adminGmails[] }
//        (adminEmail/adminUsername are the primary entries of the allowlist)
// POST -> { adminEmail?, adminUsername?, addAdminGmail?, removeAdminGmail? }
//   adminEmail / adminUsername replace the PRIMARY allowlist entry.
//   addAdminGmail appends a Gmail to the allowlist (and grants is_admin=1
//   to that account if it already exists). removeAdminGmail removes one
//   (and revokes is_admin from that account, unless it is the requester's
//   own Gmail — self-removal is rejected — or the last remaining Gmail).
//   Passwords are never touched by this endpoint.
//   Allowlist changes apply to future registrations/logins immediately;
//   the is_admin flag on existing users is synced for the affected
//   identities as described above; other users' flags are left untouched.
export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;
  const list = await getAdminAllowlist(context.env);
  return json({
    adminEmail: list.emails[0] ?? '',
    adminUsername: list.usernames[0] ?? '',
    adminGmails: list.emails,
  });
}

export async function onRequestPost(context: EventContext<Env, any, any>): Promise<Response> {
  const checked = await requireAdminUnlocked(context.env, context.request);
  if ('response' in checked) return checked.response;
  const { env } = context;

  const body = await readJsonBody(context.request);
  if (!body) {
    return error('Invalid request body.', 'অনুরোধের তথ্য ঠিক নয়।', 400);
  }

  const list = await getAdminAllowlist(env);
  const emails = [...list.emails];
  const usernames = [...list.usernames];
  const me = checked.user;

  const parseEmail = (raw: unknown): string | null => {
    if (raw === undefined || raw === null) return null;
    const value = normalizeIdentifier(String(raw));
    return EMAIL_RE.test(value) ? value : '';
  };

  if (body.adminEmail !== undefined) {
    const value = parseEmail(body.adminEmail);
    if (value === '') {
      return error('Invalid admin email.', 'অ্যাডমিন জিমেইল ঠিক নয়।', 400);
    }
    if (value) {
      if (emails.length === 0) emails.push(value);
      else emails[0] = value;
      // The account holding the new primary Gmail is an Admin.
      await env.DB.prepare('UPDATE users SET is_admin = 1 WHERE lower(email) = ?')
        .bind(value)
        .run();
    }
  }

  if (body.adminUsername !== undefined) {
    const value = String(body.adminUsername).trim().toLowerCase();
    if (!value || !/^[a-z0-9_.-]{3,30}$/.test(value)) {
      return error('Invalid admin username.', 'অ্যাডমিন ইউজারনেম ঠিক নয়।', 400);
    }
    if (usernames.length === 0) usernames.push(value);
    else usernames[0] = value;
    await env.DB.prepare('UPDATE users SET is_admin = 1 WHERE lower(username) = ?')
      .bind(value)
      .run();
  }

  if (body.addAdminGmail !== undefined) {
    const value = parseEmail(body.addAdminGmail);
    if (value === '') {
      return error('Invalid Gmail to add.', 'যোগ করার জিমেইলটি ঠিক নয়।', 400);
    }
    if (value && !emails.includes(value)) {
      emails.push(value);
      await env.DB.prepare('UPDATE users SET is_admin = 1 WHERE lower(email) = ?')
        .bind(value)
        .run();
    }
  }

  if (body.removeAdminGmail !== undefined) {
    const value = parseEmail(body.removeAdminGmail);
    if (value === '') {
      return error('Invalid Gmail to remove.', 'সরানোর জিমেইলটি ঠিক নয়।', 400);
    }
    if (value) {
      if (me.email && value === me.email.toLowerCase()) {
        return error(
          'You cannot remove your own Gmail from the Admin list.',
          'নিজের জিমেইল অ্যাডমিন তালিকা থেকে সরানো যাবে না।',
          400,
        );
      }
      if (emails.length <= 1 && emails.includes(value)) {
        return error(
          'Cannot remove the last Admin Gmail.',
          'শেষ অ্যাডমিন জিমেইলটি সরানো যাবে না।',
          400,
        );
      }
      const idx = emails.indexOf(value);
      if (idx >= 0) {
        emails.splice(idx, 1);
        await env.DB.prepare('UPDATE users SET is_admin = 0 WHERE lower(email) = ?')
          .bind(value)
          .run();
      }
    }
  }

  await setSetting(env, 'admin_emails', emails.join(','));
  await setSetting(env, 'admin_usernames', usernames.join(','));
  return json({
    adminEmail: emails[0] ?? '',
    adminUsername: usernames[0] ?? '',
    adminGmails: emails,
  });
}
