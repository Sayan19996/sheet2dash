import { configError, isMock, isPlan, json, planInfo } from '../_lib/env';
import type { Env } from '../_lib/env';
import { createOrder } from '../_lib/razorpay';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const err = configError(env);
  if (err) return json({ error: 'Payments are not configured yet.' }, 503);
  let body: { plan?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  if (!isPlan(body.plan)) return json({ error: 'Unknown plan' }, 400);
  const info = planInfo(env, body.plan);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);

  if (isMock(env)) {
    return json({ mock: true, orderId: `mock_${rand}`, amount: info.amount, currency: info.currency, name: info.name, keyId: '' });
  }
  try {
    const order = await createOrder(env, {
      amount: info.amount,
      currency: info.currency,
      receipt: `s2d_${Date.now()}_${rand}`.slice(0, 40),
      notes: { plan: info.plan, product: 'sheet2dash' },
    });
    return json({ mock: false, orderId: order.id, amount: order.amount, currency: order.currency, name: info.name, keyId: env.RAZORPAY_KEY_ID });
  } catch (e) {
    console.error('order failed', e);
    return json({ error: 'Could not start the payment. Please try again in a minute.' }, 502);
  }
};
