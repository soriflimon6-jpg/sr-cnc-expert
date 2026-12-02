// Shared Cloudflare Pages Functions environment typing.
// Env.DB is the D1 binding from wrangler.toml (database_name sr-cnc-expert).

export interface Env {
  DB: D1Database;
  APP_NAME?: string;
  DEFAULT_EXTRUDE_THICKNESS?: string;
  // Google sign-in (OAuth 2.0 client). Set ONLY via Cloudflare secrets
  // (`wrangler secret put GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) —
  // never in wrangler.toml and never in git. When unset, the Google
  // login endpoint answers 501 and the button shows a clear message.
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

export function error(message: string, messageBn: string, status = 400): Response {
  return json({ error: message, error_bn: messageBn }, status);
}

/** Round a number to 2 decimals (display hygiene). Raw float subtraction
 *  of two 2-decimal bounds (e.g. 6287.52 - 6029.00) can otherwise produce
 *  values like 258.52999999999997 in JSON and on cards. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Round every value of a stored [minx, miny, maxx, maxy] bounds array. */
export function roundBounds(bounds: unknown): [number, number, number, number] | null {
  if (!Array.isArray(bounds) || bounds.length !== 4) return null;
  return (bounds as number[]).map((v) => round2(Number(v))) as [number, number, number, number];
}

/** Client IP for best-effort rate limiting (see src/lib/rate-limit.ts). */
export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? 'unknown';
}
