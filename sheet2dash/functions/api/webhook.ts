import { json } from '../_lib/env';
import type { Env } from '../_lib/env';
import { hmacHex, safeEqual } from '../_lib/crypto';

/**
 * Razorpay webhook (Dashboard → Settings → Webhooks → URL https://<your-domain>/api/webhook,
 * events: payment.captured, order.paid, refund.processed). Keeps an order record in KV if bound.
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return json({ error: 'Webhook secret not set' }, 503);
  const raw = await request.text();
  const sig = request.headers.get('x-razorpay-signature') ?? '';
  const expected = await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw);
  if (!safeEqual(sig, expected)) return json({ error: 'Bad signature' }, 401);

  let evt: { event?: string; payload?: { payment?: { entity?: Record<string, unknown> }; refund?: { entity?: Record<string, unknown> } } };
  try {
    evt = JSON.parse(raw);
  } catch {
    return json({ error: 'Bad JSON' }, 400);
  }
  const pay = evt.payload?.payment?.entity;
  console.log('razorpay webhook', evt.event, pay?.id, pay?.order_id, pay?.amount);
  if (env.ORDERS && pay?.order_id) {
    const key = `order:${pay.order_id}`;
    const prev = (await env.ORDERS.get(key, 'json')) as Record<string, unknown> | null;
    await env.ORDERS.put(
      key,
      JSON.stringify({ ...(prev ?? {}), pid: pay.id, amount: pay.amount, email: pay.email ?? null, status: evt.event === 'refund.processed' ? 'refunded' : pay.status, webhookAt: Date.now() }),
      { expirationTtl: 60 * 60 * 24 * 400 },
    );
  }
  return json({ ok: true });
};
