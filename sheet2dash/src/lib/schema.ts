import type { Cell, ColType, Column, Dataset, Row } from './types';

/** Raw cell as it comes out of the file reader. */
export type RawCell = string | number | boolean | Date | null | undefined;
export interface RawSheet {
  name: string;
  grid: RawCell[][];
}

const CURRENCY_RE = /^(₹|rs\.?|inr|\$|usd|€|eur|£|gbp|aed|sar|¥)\s*/i;
const CURRENCY_SUFFIX_RE = /\s*(₹|rs\.?|inr|\$|usd|€|eur|£|gbp|aed|sar)$/i;

function normCurrency(sym: string): string {
  const s = sym.toLowerCase().replace('.', '');
  if (s === '₹' || s === 'rs' || s === 'inr') return '₹';
  if (s === '$' || s === 'usd') return '$';
  if (s === '€' || s === 'eur') return '€';
  if (s === '£' || s === 'gbp') return '£';
  return sym.toUpperCase();
}

export interface ParsedNumber {
  value: number;
  currency?: string;
  percent?: boolean;
}

/** Parses "₹1,23,456.50", "(1,200)", "12.5%", "-3", "1e3". Returns null when not a number. */
export function parseNumber(input: string): ParsedNumber | null {
  let s = input.trim();
  if (!s) return null;
  let currency: string | undefined;
  let percent = false;
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim();
  }
  const pre = s.match(CURRENCY_RE);
  if (pre) {
    currency = normCurrency(pre[1]);
    s = s.slice(pre[0].length);
  } else {
    const suf = s.match(CURRENCY_SUFFIX_RE);
    if (suf) {
      currency = normCurrency(suf[1]);
      s = s.slice(0, s.length - suf[0].length);
    }
  }
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  }
  if (s.endsWith('%')) {
    percent = true;
    s = s.slice(0, -1).trim();
  }
  if (!/^(\d{1,3}(,\d{2,3})*|\d+)(\.\d+)?(e[+-]?\d+)?$/i.test(s) && !/^\.\d+$/.test(s)) return null;
  let value = Number(s.replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  if (negative) value = -value;
  if (percent) value = value / 100;
  return { value, currency, percent: percent || undefined };
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
  january: 0, february: 1, march: 2, april: 3, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

function fullYear(y: number): number {
  if (y >= 100) return y;
  return y < 70 ? 2000 + y : 1900 + y;
}

function utc(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): number | null {
  if (m < 0 || m > 11 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return null;
  const t = Date.UTC(y, m, d, hh, mm, ss);
  const check = new Date(t);
  if (check.getUTCDate() !== d) return null; // 31 Feb etc.
  return t;
}

export type DateOrder = 'dmy' | 'mdy';

/** Parses common date strings into UTC epoch ms. */
export function parseDate(input: string, order: DateOrder = 'dmy'): number | null {
  const s = input.trim();
  if (s.length < 6 || s.length > 30) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z?)?$/);
  if (m) return utc(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    const [day, mon] = order === 'dmy' ? [a, b] : [b, a];
    return utc(fullYear(+m[3]), mon - 1, day, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  }
  m = s.match(/^(\d{1,2})[-\s/]([a-z]{3,9})[-\s/,]+(\d{2}|\d{4})$/i);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon === undefined) return null;
    return utc(fullYear(+m[3]), mon, +m[1]);
  }
  m = s.match(/^([a-z]{3,9})[-\s]+(\d{1,2}),?\s+(\d{4})$/i);
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    if (mon === undefined) return null;
    return utc(+m[3], mon, +m[2]);
  }
  m = s.match(/^([a-z]{3,9})[-\s']+(\d{2}|\d{4})$/i); // "Jan-2026", "Mar 26"
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    if (mon === undefined) return null;
    return utc(fullYear(+m[2]), mon, 1);
  }
  return null;
}

function detectDateOrder(samples: string[]): DateOrder {
  let dmy = 0;
  let mdy = 0;
  for (const s of samples) {
    const m = s.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) dmy++;
    else if (+m[2] > 12) mdy++;
  }
  return mdy > dmy ? 'mdy' : 'dmy';
}

function isEmpty(v: RawCell): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

/** Picks the most likely header row among the first rows (skips title rows, merged banners). */
export function detectHeaderRow(grid: RawCell[][]): number {
  const limit = Math.min(grid.length, 25);
  let width = 0;
  for (let r = 0; r < Math.min(grid.length, 60); r++) {
    const n = (grid[r] ?? []).filter((v) => !isEmpty(v)).length;
    if (n > width) width = n;
  }
  if (width === 0) return 0;
  for (let r = 0; r < limit; r++) {
    const row = grid[r] ?? [];
    const filled = row.filter((v) => !isEmpty(v));
    const texts = filled.filter((v) => typeof v === 'string' && parseNumber(v as string) === null);
    const distinct = new Set(filled.map((v) => String(v).trim().toLowerCase())).size;
    if (distinct >= Math.max(1, Math.ceil(width * 0.6)) && texts.length >= Math.max(1, Math.ceil(filled.length * 0.7))) {
      return r;
    }
  }
  return 0;
}

const ID_NAME_RE = /(^|[\s_.-])(id|code|year|yr|pin|pincode|zip|phone|mobile|contact|invoice\s*no|order\s*no|sr\.?\s*no|s\.?\s*no|serial(\s*no)?)$/i;
const TOTAL_RE = /^(grand\s*)?(sub\s*)?total\b/i;

export interface BuildResult {
  dataset: Dataset;
  notes: string[];
}

/** Turns a raw grid into a typed dataset. */
export function buildDataset(sheet: RawSheet, fileName: string, headerRow: number, overrides: Record<number, ColType> = {}): BuildResult {
  const notes: string[] = [];
  const grid = sheet.grid;
  const header = grid[headerRow] ?? [];
  let body = grid.slice(headerRow + 1).filter((r) => r && r.some((v) => !isEmpty(v)));

  // Columns = every index that has a header or any data.
  let maxCol = header.length;
  for (const r of body) if (r.length > maxCol) maxCol = r.length;
  const used: number[] = [];
  for (let c = 0; c < maxCol; c++) {
    if (!isEmpty(header[c]) || body.some((r) => !isEmpty(r[c]))) used.push(c);
  }

  // Drop trailing "Total" rows so they don't double-count.
  let dropped = 0;
  while (body.length) {
    const last = body[body.length - 1];
    const firstText = last.find((v) => typeof v === 'string' && v.trim() !== '');
    if (typeof firstText === 'string' && TOTAL_RE.test(firstText.trim())) {
      body = body.slice(0, -1);
      dropped++;
    } else break;
  }
  if (dropped) notes.push(`Removed ${dropped} "Total" row${dropped > 1 ? 's' : ''} at the bottom so totals aren't counted twice.`);

  // Unique header names.
  const seen = new Map<string, number>();
  const names = used.map((c, i) => {
    let base = isEmpty(header[c]) ? `Column ${i + 1}` : String(header[c] instanceof Date ? (header[c] as Date).toISOString().slice(0, 10) : header[c]).replace(/\s+/g, ' ').trim();
    if (!base) base = `Column ${i + 1}`;
    const n = seen.get(base.toLowerCase()) ?? 0;
    seen.set(base.toLowerCase(), n + 1);
    return n ? `${base} (${n + 1})` : base;
  });

  const columns: Column[] = [];
  const colValues: Cell[][] = [];

  used.forEach((c, i) => {
    const raw = body.map((r) => r[c]);
    const nonEmpty = raw.filter((v) => !isEmpty(v));
    const step = Math.max(1, Math.floor(nonEmpty.length / 5000));
    const sample: RawCell[] = [];
    for (let k = 0; k < nonEmpty.length; k += step) sample.push(nonEmpty[k]);

    let dates = 0;
    let nums = 0;
    let dateStrs = 0;
    const strSamples = sample.filter((v): v is string => typeof v === 'string');
    const order = detectDateOrder(strSamples.slice(0, 500));
    const currencies = new Map<string, number>();
    let percents = 0;
    let allInt = true;
    for (const v of sample) {
      if (v instanceof Date) {
        dates++;
        continue;
      }
      if (typeof v === 'number') {
        nums++;
        if (!Number.isInteger(v)) allInt = false;
        continue;
      }
      if (typeof v === 'boolean') continue;
      const s = String(v);
      const pn = parseNumber(s);
      if (pn) {
        nums++;
        if (!Number.isInteger(pn.value)) allInt = false;
        if (pn.currency) currencies.set(pn.currency, (currencies.get(pn.currency) ?? 0) + 1);
        if (pn.percent) percents++;
        continue;
      }
      if (parseDate(s, order) !== null) dateStrs++;
    }
    const n = sample.length || 1;
    let type: ColType = 'string';
    if (sample.length === 0) type = 'string';
    else if ((dates + dateStrs) / n >= 0.9 && dates + dateStrs > nums) type = 'date';
    else if (nums / n >= 0.9) type = 'number';

    const name = names[i];
    if (type === 'number' && allInt && ID_NAME_RE.test(name)) type = 'string';
    if (overrides[i]) type = overrides[i];

    let currency: string | undefined;
    if (type === 'number' && currencies.size) {
      currency = [...currencies.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }
    if (type === 'number' && !currency) {
      if (/(^|[\s(_-])(inr|rs\.?|₹|rupees?)([\s)_-]|$)/i.test(name)) currency = '₹';
      else if (/(^|[\s(_-])(usd|\$)([\s)_-]|$)/i.test(name)) currency = '$';
    }
    const percent = type === 'number' && percents / n > 0.5 ? true : undefined;

    const values: Cell[] = raw.map((v): Cell => {
      if (isEmpty(v)) return null;
      if (type === 'number') {
        if (typeof v === 'number') return Number.isFinite(v) ? v : null;
        if (v instanceof Date) return null;
        const pn = parseNumber(String(v));
        return pn ? pn.value : null;
      }
      if (type === 'date') {
        if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
        if (typeof v === 'number') {
          // Excel serial date that wasn't formatted as a date.
          return v > 20000 && v < 80000 ? Math.round((v - 25569) * 86400000) : null;
        }
        return parseDate(String(v), order);
      }
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(6));
      return String(v).replace(/\s+/g, ' ').trim() || null;
    });

    const distinct = new Set<Cell>();
    let empty = 0;
    for (const v of values) {
      if (v === null) empty++;
      else if (distinct.size <= 10000) distinct.add(v);
    }
    columns.push({ index: i, name, type, currency, percent, cardinality: distinct.size, empty });
    colValues.push(values);
  });

  const rows: Row[] = body.map((_, r) => columns.map((_c, ci) => colValues[ci][r]));
  return { dataset: { fileName, sheetName: sheet.name, columns, rows }, notes };
}
