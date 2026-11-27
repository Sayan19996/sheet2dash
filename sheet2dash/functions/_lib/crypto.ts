const enc = new TextEncoder();

async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function b64url(s: string) {
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s: string) {
  return atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
}

export interface TokenPayload {
  plan: string;
  oid: string;
  pid: string;
  exp: number; // epoch seconds
}

export async function signToken(secret: string, p: TokenPayload): Promise<string> {
  const body = b64url(JSON.stringify(p));
  const sig = await hmacHex(secret, `dl.${body}`);
  return `${body}.${sig}`;
}

export async function verifyToken(secret: string, token: string): Promise<TokenPayload | null> {
  const [body, sig] = (token || '').split('.');
  if (!body || !sig) return null;
  const expect = await hmacHex(secret, `dl.${body}`);
  if (!safeEqual(sig, expect)) return null;
  try {
    const p = JSON.parse(unb64url(body)) as TokenPayload;
    if (typeof p.exp !== 'number' || p.exp < Date.now() / 1000) return null;
    return p;
  } catch {
    return null;
  }
}
