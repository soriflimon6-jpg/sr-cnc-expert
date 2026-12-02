import type { Env } from '../../src/lib/env';
import { json } from '../../src/lib/env';

export async function onRequestGet(context: EventContext<Env, any, any>): Promise<Response> {
  let db = 'unknown';
  try {
    await context.env.DB.prepare('SELECT 1 AS ok').first();
    db = 'ok';
  } catch {
    db = 'error';
  }
  return json({ status: 'ok', app: 'SR CNC EXPERT', phase: 5, db, time: new Date().toISOString() });
}
