import type { Env } from './env';

const API = 'https://api.razorpay.com/v1';

function auth(env: Env) {
  return `Basic ${btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`)}`;
}

export interface RzpOrder {
  id: string;
  amount: number;
  amount_paid: number;
  currency: string;
  status: 'created' | 'attempted' | 'paid';
  notes: Record<string, string>;
}
export interface RzpPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  email?: string;
  contact?: string;
  created_at: number;
}

async function call<T>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: auth(env), 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = `Razorpay ${res.status}`;
    try {
      msg = (JSON.parse(text) as { error?: { description?: string } }).error?.description ?? msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return JSON.parse(text) as T;
}

export const createOrder = (env: Env, body: { amount: number; currency: string; receipt: string; notes: Record<string, string> }) =>
  call<RzpOrder>(env, '/orders', { method: 'POST', body: JSON.stringify(body) });

export const fetchOrder = (env: Env, id: string) => call<RzpOrder>(env, `/orders/${encodeURIComponent(id)}`);
export const fetchPayment = (env: Env, id: string) => call<RzpPayment>(env, `/payments/${encodeURIComponent(id)}`);

export const capturePayment = (env: Env, id: string, amount: number, currency: string) =>
  call<RzpPayment>(env, `/payments/${encodeURIComponent(id)}/capture`, { method: 'POST', body: JSON.stringify({ amount, currency }) });
