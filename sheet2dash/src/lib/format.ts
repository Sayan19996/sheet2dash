import type { Agg, Measure } from './types';

export interface FmtOpts {
  compact?: boolean;
  /** PDF fonts can't draw ₹ — use "Rs." instead. */
  ascii?: boolean;
}

function indianCompact(abs: number): [number, string] | null {
  if (abs >= 1e7) return [abs / 1e7, ' Cr'];
  if (abs >= 1e5) return [abs / 1e5, ' L'];
  if (abs >= 1e3) return [abs / 1e3, 'K'];
  return null;
}
function westernCompact(abs: number): [number, string] | null {
  if (abs >= 1e9) return [abs / 1e9, 'B'];
  if (abs >= 1e6) return [abs / 1e6, 'M'];
  if (abs >= 1e3) return [abs / 1e3, 'K'];
  return null;
}

export function fmtNumber(v: number | null | undefined, opts: FmtOpts & { currency?: string; percent?: boolean; decimals?: number } = {}): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  if (opts.percent) return `${(v * 100).toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
  const cur = opts.currency ? (opts.ascii && opts.currency === '₹' ? 'Rs. ' : opts.currency) : '';
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  const indian = !opts.currency || opts.currency === '₹';
  if (opts.compact) {
    const c = indian ? indianCompact(abs) : westernCompact(abs);
    if (c) {
      const [n, suffix] = c;
      return `${sign}${cur}${n.toLocaleString('en-IN', { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 })}${suffix}`;
    }
  }
  const decimals = opts.decimals ?? (abs >= 1000 || Number.isInteger(v) ? 0 : abs >= 1 ? 2 : 3);
  return `${sign}${cur}${abs.toLocaleString(indian ? 'en-IN' : 'en-US', { maximumFractionDigits: decimals, minimumFractionDigits: 0 })}`;
}

/** Formats an aggregated measure value. Count/distinct are plain integers. */
export function fmtMeasure(v: number | null | undefined, m: Measure, agg: Agg, opts: FmtOpts = {}): string {
  if (m.col === null || agg === 'count' || agg === 'distinct') return fmtNumber(v, { ...opts, decimals: 0 });
  return fmtNumber(v, { ...opts, currency: m.currency, percent: m.percent });
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  return `${(v * 100).toFixed(digits)}%`;
}

export function fmtDate(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '';
  const d = new Date(ms);
  const hasTime = d.getUTCHours() || d.getUTCMinutes();
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const date = `${String(d.getUTCDate()).padStart(2, '0')} ${M[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return hasTime ? `${date} ${d.toISOString().slice(11, 16)}` : date;
}

export function toInputDate(ms: number | null): string {
  return ms === null ? '' : new Date(ms).toISOString().slice(0, 10);
}
export function fromInputDate(s: string, endOfDay = false): number | null {
  if (!s) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  return endOfDay ? t + 86400000 - 1 : t;
}

/** Excel number format matching a measure. */
export function excelNumFmt(m: Measure, agg: Agg): string {
  if (m.col === null || agg === 'count' || agg === 'distinct') return '#,##0';
  if (m.percent) return '0.0%';
  if (m.currency) return `"${m.currency}"#,##0.00`;
  return '#,##0.00';
}
