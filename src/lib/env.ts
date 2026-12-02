// Shared Cloudflare Pages Functions environment typing.
// Env.DB is the D1 binding from wrangler.toml (database_name sr-cnc-expert).

export interface Env {
  DB: D1Database;
  APP_NAME?: string;
  DEFAULT_EXTRUDE_THICKNESS?: string;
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

/** Client IP for best-effort rate limiting (see src/lib/rate-limit.ts). */
export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? 'unknown';
}
