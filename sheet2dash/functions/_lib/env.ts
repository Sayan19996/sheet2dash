export interface Env {
  RAZORPAY_KEY_ID: string;
  RAZORPAY_KEY_SECRET: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  TOKEN_SECRET: string;
  MOCK_PAYMENTS?: string;
  PRICE_PIVOT?: string;
  PRICE_SLICER?: string;
  PRICE_PREMIUM?: string;
  TOKEN_TTL_MINUTES?: string;
  GEMINI_API_KEY?: string;
  CHAT_RATE_LIMITER?: RateLimit;
  ORDERS?: KVNamespace;
}

export type Plan = 'pivot' | 'slicer' | 'premium';
export const PLANS: Plan[] = ['pivot', 'slicer', 'premium'];

const NAMES: Record<Plan, string> = {
  pivot: 'Pivot Table Dashboard',
  slicer: 'Slicer Dashboard',
  premium: 'Premium Interactive Dashboard',
};
const DEFAULT_PAISE: Record<Plan, number> = { pivot: 4900, slicer: 9900, premium: 19900 };

/** Server-side price list. The client never decides the amount. */
export function planInfo(env: Env, plan: Plan) {
  const raw = { pivot: env.PRICE_PIVOT, slicer: env.PRICE_SLICER, premium: env.PRICE_PREMIUM }[plan];
  const n = Number(raw);
  const amount = Number.isInteger(n) && n >= 100 ? n : DEFAULT_PAISE[plan];
  return { plan, name: NAMES[plan], amount, currency: 'INR' as const };
}

export function isPlan(x: unknown): x is Plan {
  return typeof x === 'string' && (PLANS as string[]).includes(x);
}

export const isMock = (env: Env) => env.MOCK_PAYMENTS === 'true';

export function json(data: unknown, status = 200, extra: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

export function configError(env: Env): string | null {
  if (!env.TOKEN_SECRET || env.TOKEN_SECRET.length < 32) return 'TOKEN_SECRET is missing or shorter than 32 characters';
  if (isMock(env)) return null;
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return 'Razorpay keys are not configured';
  return null;
}
