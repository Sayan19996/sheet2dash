import { configError, isMock, isPlan, json, planInfo } from '../_lib/env';
import type { Env, Plan } from '../_lib/env';
import { hmacHex, safeEqual, signToken } from '../_lib/crypto';
import { capturePayment, fetchOrder, fetchPayment } from '../_lib/razorpay';

const ORDER_RE = /^order_[A-Za-z0-9]{6,40}$/;
const PAY_RE = /^pay_[A-Za-z0-9]{6,40}$/;
const RECOVER_WINDOW_S = 7 * 24 * 3600;

interface Body {
  plan?: unknown;
  razorpay_order_id?: unknown;
  razorpay_payment_id?: unknown;
  razorpay_signature?: unknown;
  /** Re-download after closing the tab: no signature, checked against Razorpay instead. */
  recover?: boolean;
}

async function issue(env: Env, plan: Plan, oid: string, pid: string) {
  const ttl = Math.min(24 * 60, Math.max(5, Number(env.TOKEN_TTL_MINUTES) || 120));
  const exp = Math.floor(Date.now() / 1000) + ttl * 60;
  const token = await signToken(env.TOKEN_SECRET, { plan, oid, pid, exp });
  return json({ token, plan, expiresAt: exp * 1000, orderId: oid, paymentId: pid });
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (configError(env)) return json({ error: 'Payments are not configured yet.' }, 503);
  let b: Body;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  if (!isPlan(b.plan)) return json({ error: 'Unknown plan' }, 400);
  const plan = b.plan;
  let oid = String(b.razorpay_order_id ?? '');
  const pid = String(b.razorpay_payment_id ?? '');

  if (isMock(env)) {
    if (!/^mock_[a-z0-9]{12}$/.test(oid)) return json({ error: 'Invalid mock order' }, 400);
    return issue(env, plan, oid, `mockpay_${oid.slice(5)}`);
  }

  if (!PAY_RE.test(pid)) return json({ error: 'That does not look like a Razorpay payment ID (pay_...)' }, 400);
  if (!b.recover) {
    if (!ORDER_RE.test(oid)) return json({ error: 'Invalid order reference' }, 400);
    const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, `${oid}|${pid}`);
    if (!safeEqual(String(b.razorpay_signature ?? ''), expected)) return json({ error: 'Payment signature did not match' }, 400);
  }

  try {
    const info = planInfo(env, plan);
    const payment = await fetchPayment(env, pid);
    if (b.recover) oid = payment.order_id;
    if (!ORDER_RE.test(oid)) return json({ error: 'Payment has no order' }, 400);
    const order = await fetchOrder(env, oid);
    if (payment.order_id !== oid) return json({ error: 'Payment does not belong to this order' }, 400);
    if (order.notes?.plan !== plan || order.notes?.product !== 'sheet2dash') return json({ error: 'This payment was for a different dashboard type' }, 400);
    if (order.amount < info.amount || order.currency !== info.currency) return json({ error: 'Amount mismatch' }, 400);
    if (b.recover && Date.now() / 1000 - payment.created_at > RECOVER_WINDOW_S) return json({ error: 'This payment is older than 7 days. Please contact support.' }, 400);

    let status = payment.status;
    if (status === 'authorized') {
      // Capture now so the money actually settles (also enable auto-capture in the Razorpay dashboard).
      const cap = await capturePayment(env, pid, payment.amount, payment.currency);
      status = cap.status;
    }
    if (status !== 'captured') return json({ error: `Payment is ${status}, not completed` }, 402);

    if (env.ORDERS) {
      await env.ORDERS.put(`order:${oid}`, JSON.stringify({ plan, pid, amount: payment.amount, email: payment.email ?? null, at: Date.now(), via: b.recover ? 'recover' : 'checkout' }), { expirationTtl: 60 * 60 * 24 * 400 });
    }
    return issue(env, plan, oid, pid);
  } catch (e) {
    console.error('verify failed', e);
    return json({ error: 'Could not confirm the payment with Razorpay. If money was deducted, use “Already paid?” with your payment ID in a minute.' }, 502);
  }
};
