import type { Env } from '../../../../src/lib/env';
import { error, clientIp } from '../../../../src/lib/env';
import { parseGeometry, toSvg, toDxf, toStl } from '../../../../src/lib/geometry';
import { checkRateLimit, pruneBuckets } from '../../../../src/lib/rate-limit';
import { getSession } from '../../../../src/lib/auth';
import { logActivity } from '../../../../src/lib/activity';

// GET /api/designs/:id/export?format=dxf|svg|stl&thickness=18
// Real files generated from the stored geometry. No fake downloads.
// Rate limit: 30 exports / minute / IP (best-effort, in-memory; see rate-limit.ts).
// LOGIN REQUIRED (owner rule, from the first software): public-library
// downloads are a signed-in feature — guests get 401 and the design page
// shows a login prompt instead of a bare error. Private designs stay
// Admin-only (non-admins get the same 404 as an unknown id).
// STL: closed polylines extruded at `thickness` source units. Source units are
// UNKNOWN, so the STL header and the UI must say so — never claim mm or inch.

const FORMATS = {
  dxf: { contentType: 'application/dxf', ext: 'dxf' },
  svg: { contentType: 'image/svg+xml', ext: 'svg' },
  stl: { contentType: 'model/stl', ext: 'stl' },
} as const;

export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  pruneBuckets();
  const ip = clientIp(context.request);
  const rl = checkRateLimit(`export:${ip}`, 30, 60);
  if (!rl.allowed) {
    return error(
      `Too many export requests. Try again in ${rl.retryAfterSeconds ?? 60} seconds.`,
      `অনেক বেশি ডাউনলোড অনুরোধ। ${rl.retryAfterSeconds ?? 60} সেকেন্ড পরে আবার চেষ্টা করুন।`,
      429,
    );
  }

  const id = String(context.params.id ?? '');
  if (!/^[a-zA-Z0-9_]+$/.test(id)) {
    return error('Invalid design id.', 'ভুল ডিজাইন আইডি।', 400);
  }
  const url = new URL(context.request.url);
  const format = url.searchParams.get('format') ?? '';
  if (!(format in FORMATS)) {
    return error('format must be dxf, svg or stl.', 'ফরম্যাট dxf, svg বা stl হতে হবে।', 400);
  }
  const thicknessRaw = Number(url.searchParams.get('thickness') ?? context.env.DEFAULT_EXTRUDE_THICKNESS ?? '18');
  const thickness = Number.isFinite(thicknessRaw) ? Math.min(100, Math.max(1, thicknessRaw)) : 18;

  const row = await context.env.DB.prepare(
    `SELECT slug, geometry_json, visibility FROM designs WHERE id = ?`,
  )
    .bind(id)
    .first();
  if (!row) {
    return error('Design not found.', 'ডিজাইনটি পাওয়া যায়নি।', 404);
  }
  // Downloads require a signed-in account, for public designs too.
  // Order matters: a private design answers 404 to everyone but an Admin
  // (never leak that it exists) — the 401 applies only to PUBLIC designs.
  const sessionUser: Awaited<ReturnType<typeof getSession>> = await getSession(context.env, context.request);
  if (row.visibility !== 'public') {
    // Private design: signed-in Admin only; everyone else gets the same
    // 404 as an unknown id (never leak that it exists).
    if (!sessionUser || !sessionUser.isAdmin) {
      return error('Design not found.', 'ডিজাইনটি পাওয়া যায়নি।', 404);
    }
  } else if (!sessionUser) {
    return error('Sign in required to download.', 'ডাউনলোড করতে সাইন ইন করুন।', 401);
  }
  let geometry;
  try {
    geometry = parseGeometry(String(row.geometry_json));
  } catch {
    return error('Stored geometry is corrupt.', 'সংরক্ষিত জ্যামিতি নষ্ট হয়েছে।', 500);
  }

  const meta = FORMATS[format as keyof typeof FORMATS];
  const filename = `${row.slug}.${meta.ext}`;
  let body: string;
  let extraHeaders: Record<string, string> = {};
  if (format === 'dxf') {
    body = toDxf(geometry);
  } else if (format === 'svg') {
    body = toSvg(geometry, { title: `SR CNC EXPERT — ${row.slug}` });
  } else {
    const { stl, used, skippedOpen, triangles } = await toStl(geometry, thickness);
    body = stl;
    // Honest provenance headers: extrusion, not a carved relief.
    extraHeaders = {
      'x-sr-cnc-extruded-contours': String(used),
      'x-sr-cnc-skipped-open-contours': String(skippedOpen),
      'x-sr-cnc-triangles': String(triangles),
      'x-sr-cnc-thickness': String(thickness),
      'x-sr-cnc-units': 'unknown',
    };
  }
  if (!body || body.length === 0) {
    return error('Export produced an empty file.', 'এক্সপোর্ট খালি ফাইল তৈরি করেছে।', 500);
  }
  // Log signed-in downloads. sessionUser was resolved above (a valid
  // session is now required for every export).
  await logActivity(context.env, sessionUser.id, 'design.download', { designId: id, format });
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': `${meta.contentType}; charset=utf-8`,
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}
