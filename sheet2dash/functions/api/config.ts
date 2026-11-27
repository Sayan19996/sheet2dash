import { PLANS, configError, isMock, json, planInfo } from '../_lib/env';
import type { Env } from '../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  return json({
    mock: isMock(env),
    keyId: isMock(env) ? '' : env.RAZORPAY_KEY_ID,
    ready: configError(env) === null,
    assistantReady: Boolean(env.GEMINI_API_KEY),
    plans: PLANS.map((p) => planInfo(env, p)),
  }, 200, { 'cache-control': 'public, max-age=60' });
};
