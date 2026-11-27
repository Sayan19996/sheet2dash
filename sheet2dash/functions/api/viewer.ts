import { json } from '../_lib/env';
import type { Env } from '../_lib/env';
import { verifyToken } from '../_lib/crypto';
import { VIEWER_CSS, VIEWER_JS } from '../_lib/viewer-bundle';

/** Hands the offline interactive viewer only to holders of a paid download token. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = request.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!env.TOKEN_SECRET) return json({ error: 'Not configured' }, 503);
  const p = await verifyToken(env.TOKEN_SECRET, token);
  if (!p) return json({ error: 'Download link expired or invalid' }, 401);
  return json({ js: VIEWER_JS, css: VIEWER_CSS }, 200, { 'cache-control': 'private, no-store' });
};
