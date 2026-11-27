import type { DashboardType } from './types';

export interface PlanInfo {
  plan: DashboardType;
  name: string;
  amount: number; // paise
  currency: 'INR';
}
export interface PayConfig {
  mock: boolean;
  keyId: string;
  ready: boolean;
  assistantReady?: boolean;
  plans: PlanInfo[];
}
export interface Grant {
  token: string;
  plan: DashboardType;
  expiresAt: number;
  orderId: string;
  paymentId: string;
}

export const FALLBACK_PLANS: PlanInfo[] = [
  { plan: 'pivot', name: 'Pivot Table Dashboard', amount: 4900, currency: 'INR' },
  { plan: 'slicer', name: 'Slicer Dashboard', amount: 9900, currency: 'INR' },
  { plan: 'premium', name: 'Premium Interactive Dashboard', amount: 19900, currency: 'INR' },
];

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export async function getConfig(): Promise<PayConfig> {
  try {
    const r = await fetch('/api/config');
    if (!r.ok) throw new Error();
    return (await r.json()) as PayConfig;
  } catch {
    return { mock: false, keyId: '', ready: false, plans: FALLBACK_PLANS };
  }
}

const KEY = 's2d-grants';
function readGrants(): Grant[] {
  try {
    return (JSON.parse(sessionStorage.getItem(KEY) || '[]') as Grant[]).filter((g) => g.expiresAt > Date.now() + 60_000);
  } catch {
    return [];
  }
}
export function cachedGrant(plan: DashboardType): Grant | null {
  return readGrants().find((g) => g.plan === plan) ?? null;
}
function saveGrant(g: Grant) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...readGrants().filter((x) => x.plan !== g.plan), g]));
  } catch {
    /* private mode */
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (ev: string, cb: (r: { error: { description: string } }) => void) => void };
  }
}

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Razorpay. Check your internet connection or disable ad-blockers for this site.'));
    document.head.appendChild(s);
  });
}

export class PaymentCancelled extends Error {}

interface OrderRes {
  mock: boolean;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  keyId: string;
}

export async function purchase(plan: DashboardType, opts: { confirmMock: (amount: number) => Promise<boolean>; brandColor?: string }): Promise<Grant> {
  const order = await post<OrderRes>('/api/order', { plan });
  if (order.mock) {
    const ok = await opts.confirmMock(order.amount);
    if (!ok) throw new PaymentCancelled('Payment cancelled');
    const g = await post<Grant>('/api/verify', { plan, razorpay_order_id: order.orderId });
    saveGrant(g);
    return g;
  }
  await loadCheckout();
  return new Promise<Grant>((resolve, reject) => {
    let lastError: string | null = null;
    const rzp = new window.Razorpay!({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      order_id: order.orderId,
      name: 'Sheet2Dash',
      description: order.name,
      notes: { plan },
      theme: { color: opts.brandColor ?? '#1757ac' },
      retry: { enabled: true, max_count: 3 },
      handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        try {
          const g = await post<Grant>('/api/verify', { plan, ...resp });
          saveGrant(g);
          resolve(g);
        } catch (e) {
          reject(new Error(`${(e as Error).message}. Your payment ID is ${resp.razorpay_payment_id} — keep it for support.`));
        }
      },
      modal: { ondismiss: () => reject(lastError ? new Error(lastError) : new PaymentCancelled('Payment cancelled')), confirm_close: true },
    });
    // Checkout lets the buyer retry inside the modal, so only remember the failure.
    rzp.on('payment.failed', (r) => {
      lastError = r.error?.description || 'Payment failed';
    });
    rzp.open();
  });
}

export async function recover(plan: DashboardType, paymentId: string): Promise<Grant> {
  const g = await post<Grant>('/api/verify', { plan, razorpay_payment_id: paymentId.trim(), recover: true });
  saveGrant(g);
  return g;
}
