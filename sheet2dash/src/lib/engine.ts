import type { Agg, Cell, Column, Dataset, DateBucket, DateRange, Dim, DimId, Filters, Measure, MeasureId, Row } from './types';

export const BLANK = '(blank)';
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const BUCKET_LABEL: Record<DateBucket, string> = {
  year: 'Year',
  quarter: 'Quarter',
  month: 'Month',
  week: 'Week',
  day: 'Day',
  weekday: 'Weekday',
  monthname: 'Month of year',
};
export const DATE_BUCKETS: DateBucket[] = ['year', 'quarter', 'month', 'week', 'day', 'monthname', 'weekday'];

export const AGG_LABEL: Record<Agg, string> = {
  sum: 'Sum',
  count: 'Count',
  avg: 'Average',
  min: 'Minimum',
  max: 'Maximum',
  distinct: 'Distinct count',
};

/* ---------------------------------------------------------------- fields */

export function listDims(ds: Dataset): Dim[] {
  const out: Dim[] = [];
  for (const c of ds.columns) {
    if (c.type === 'string') out.push({ id: `c:${c.index}`, label: c.name, col: c.index, ordered: false });
  }
  for (const c of ds.columns) {
    if (c.type !== 'date') continue;
    for (const b of DATE_BUCKETS) {
      out.push({ id: `d:${c.index}:${b}`, label: `${c.name} · ${BUCKET_LABEL[b]}`, col: c.index, bucket: b, ordered: true });
    }
  }
  return out;
}

export function listMeasures(ds: Dataset): Measure[] {
  const out: Measure[] = [{ id: 'count', label: 'Number of rows', col: null }];
  for (const c of ds.columns) {
    if (c.type === 'number') out.push({ id: `m:${c.index}`, label: c.name, col: c.index, currency: c.currency, percent: c.percent });
  }
  return out;
}

export function getDim(ds: Dataset, id: DimId): Dim | undefined {
  const [kind, colS, bucket] = id.split(':');
  const col = ds.columns[Number(colS)];
  if (!col) return undefined;
  if (kind === 'c') return { id, label: col.name, col: col.index, ordered: false };
  if (kind === 'd' && bucket) return { id, label: `${col.name} · ${BUCKET_LABEL[bucket as DateBucket]}`, col: col.index, bucket: bucket as DateBucket, ordered: true };
  return undefined;
}

export function getMeasure(ds: Dataset, id: MeasureId): Measure {
  if (id === 'count' || !id) return { id: 'count', label: 'Number of rows', col: null };
  const col = ds.columns[Number(id.split(':')[1])];
  if (!col) return { id: 'count', label: 'Number of rows', col: null };
  return { id, label: col.name, col: col.index, currency: col.currency, percent: col.percent };
}

export function measureTitle(m: Measure, agg: Agg): string {
  if (m.col === null) return 'Rows';
  if (agg === 'sum') return m.label;
  return `${AGG_LABEL[agg]} of ${m.label}`;
}

/* ----------------------------------------------------------- date keys */

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

export function bucketKey(ms: number, b: DateBucket): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  switch (b) {
    case 'year':
      return String(y);
    case 'quarter':
      return `${y}-Q${Math.floor(m / 3) + 1}`;
    case 'month':
      return `${y}-${pad(m + 1)}`;
    case 'week': {
      const day = (d.getUTCDay() + 6) % 7; // Monday = 0
      const start = new Date(Date.UTC(y, m, d.getUTCDate() - day));
      return `${start.getUTCFullYear()}-${pad(start.getUTCMonth() + 1)}-${pad(start.getUTCDate())}`;
    }
    case 'day':
      return `${y}-${pad(m + 1)}-${pad(d.getUTCDate())}`;
    case 'weekday':
      return `${(d.getUTCDay() + 6) % 7}`;
    case 'monthname':
      return pad(m + 1);
  }
}

export function keyLabel(dim: Dim | undefined, key: string): string {
  if (!dim || !dim.bucket || key === BLANK) return key;
  switch (dim.bucket) {
    case 'year':
      return key;
    case 'quarter': {
      const [y, q] = key.split('-');
      return `${q} ${y}`;
    }
    case 'month': {
      const [y, m] = key.split('-');
      return `${MONTH_SHORT[Number(m) - 1]} ${y}`;
    }
    case 'week':
    case 'day': {
      const [y, m, d] = key.split('-');
      return `${Number(d)} ${MONTH_SHORT[Number(m) - 1]} ${y}`;
    }
    case 'weekday':
      return WEEKDAY[(Number(key) + 1) % 7];
    case 'monthname':
      return MONTH_SHORT[Number(key) - 1];
  }
}

export type KeyFn = (row: Row) => string;

export function keyFn(dim: Dim): KeyFn {
  const c = dim.col;
  if (dim.bucket) {
    const b = dim.bucket;
    return (row) => {
      const v = row[c];
      return typeof v === 'number' ? bucketKey(v, b) : BLANK;
    };
  }
  return (row) => {
    const v = row[c];
    return v === null || v === '' ? BLANK : String(v);
  };
}

/* ------------------------------------------------------------ filtering */

export function applyFilters(ds: Dataset, filters: Filters, range: DateRange | null, exclude?: DimId): Row[] {
  const tests: { fn: KeyFn; set: Set<string> }[] = [];
  for (const [id, keys] of Object.entries(filters)) {
    if (id === exclude || !keys || keys.length === 0) continue;
    const dim = getDim(ds, id);
    if (dim) tests.push({ fn: keyFn(dim), set: new Set(keys) });
  }
  const r = range && (range.from !== null || range.to !== null) ? range : null;
  if (!tests.length && !r) return ds.rows;
  const from = r?.from ?? -Infinity;
  const to = r?.to ?? Infinity;
  const rc = r?.col ?? -1;
  return ds.rows.filter((row) => {
    if (r) {
      const v = row[rc];
      if (typeof v !== 'number' || v < from || v > to) return false;
    }
    for (const t of tests) if (!t.set.has(t.fn(row))) return false;
    return true;
  });
}

/* ---------------------------------------------------------- aggregation */

export class Acc {
  sum = 0;
  n = 0; // non-null values (or rows for count measure)
  rows = 0;
  min = Infinity;
  max = -Infinity;
  set: Set<Cell> | null = null;

  add(v: Cell, distinct: boolean) {
    this.rows++;
    if (distinct) {
      if (v !== null) (this.set ??= new Set()).add(v);
      return;
    }
    if (typeof v !== 'number') return;
    this.sum += v;
    this.n++;
    if (v < this.min) this.min = v;
    if (v > this.max) this.max = v;
  }

  merge(o: Acc) {
    this.sum += o.sum;
    this.n += o.n;
    this.rows += o.rows;
    if (o.min < this.min) this.min = o.min;
    if (o.max > this.max) this.max = o.max;
    if (o.set) {
      this.set ??= new Set();
      for (const v of o.set) this.set.add(v);
    }
  }

  value(agg: Agg, countRows: boolean): number | null {
    if (countRows) return this.rows;
    switch (agg) {
      case 'sum':
        return this.n ? this.sum : 0;
      case 'count':
        return this.n;
      case 'avg':
        return this.n ? this.sum / this.n : null;
      case 'min':
        return this.n ? this.min : null;
      case 'max':
        return this.n ? this.max : null;
      case 'distinct':
        return this.set?.size ?? 0;
    }
  }
}

export interface Measurer {
  get: (row: Row) => Cell;
  distinct: boolean;
  countRows: boolean;
  agg: Agg;
  val: (a: Acc) => number | null;
}

export function measurer(m: Measure, agg: Agg): Measurer {
  const countRows = m.col === null;
  const c = m.col ?? 0;
  const distinct = !countRows && agg === 'distinct';
  return {
    get: countRows ? () => 1 : (row) => row[c],
    distinct,
    countRows,
    agg,
    val: (a) => a.value(agg, countRows),
  };
}

export function total(rows: Row[], mz: Measurer): number | null {
  const a = new Acc();
  for (const r of rows) a.add(mz.get(r), mz.distinct);
  return mz.val(a);
}

export function groupAcc(rows: Row[], fn: KeyFn, mz: Measurer): Map<string, Acc> {
  const out = new Map<string, Acc>();
  for (const r of rows) {
    const k = fn(r);
    let a = out.get(k);
    if (!a) out.set(k, (a = new Acc()));
    a.add(mz.get(r), mz.distinct);
  }
  return out;
}

export interface Bucket {
  key: string;
  label: string;
  value: number | null;
  rows: number;
  other?: boolean;
}

/** Group, sort, and fold the tail into "Other". Ordered dims keep key order and never fold. */
export function grouped(rows: Row[], dim: Dim, mz: Measurer, opts: { top?: number; sort?: 'value' | 'key' } = {}): Bucket[] {
  const accs = groupAcc(rows, keyFn(dim), mz);
  let list: (Bucket & { acc: Acc })[] = [...accs.entries()].map(([key, a]) => ({ key, label: keyLabel(dim, key), value: mz.val(a), rows: a.rows, acc: a }));
  const sort = opts.sort ?? (dim.ordered ? 'key' : 'value');
  if (sort === 'key') list.sort((a, b) => (a.key === BLANK ? 1 : b.key === BLANK ? -1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  else list.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
  const top = opts.top;
  if (top && !dim.ordered && list.length > top) {
    const head = list.slice(0, top - 1);
    const other = new Acc();
    let n = 0;
    for (const x of list.slice(top - 1)) {
      other.merge(x.acc);
      n++;
    }
    list = [...head, { key: '__other__', label: `Other (${n})`, value: mz.val(other), rows: other.rows, acc: other, other: true }];
  }
  return list.map(({ key, label, value, rows, other }) => ({ key, label, value, rows, other }));
}

/* ----------------------------------------------------------------- pivot */

export interface PivotResult {
  rowKeys: string[][];
  colKeys: string[];
  cell: (rowKey: string[], colKey: string | null) => number | null;
  sub: (first: string, colKey: string | null) => number | null;
  grand: (colKey: string | null) => number | null;
}

const SEP = '\u0001';

export function pivot(rows: Row[], rowDims: Dim[], colDim: Dim | null, mz: Measurer, sortBy: 'label' | 'value'): PivotResult {
  const rfns = rowDims.map(keyFn);
  const cfn = colDim ? keyFn(colDim) : null;
  const cells = new Map<string, Acc>();
  const subs = new Map<string, Acc>();
  const grand = new Map<string, Acc>();
  const rowSet = new Map<string, string[]>();
  const colSet = new Set<string>();
  const bump = (m: Map<string, Acc>, k: string, v: Cell) => {
    let a = m.get(k);
    if (!a) m.set(k, (a = new Acc()));
    a.add(v, mz.distinct);
  };
  for (const r of rows) {
    const rk = rfns.map((f) => f(r));
    const rj = rk.join(SEP);
    if (!rowSet.has(rj)) rowSet.set(rj, rk);
    const ck = cfn ? cfn(r) : '';
    if (cfn) colSet.add(ck);
    const v = mz.get(r);
    bump(cells, rj + SEP + SEP + ck, v);
    bump(cells, rj + SEP + SEP + '*', v);
    if (rk.length) {
      bump(subs, rk[0] + SEP + ck, v);
      bump(subs, rk[0] + SEP + '*', v);
    }
    bump(grand, ck, v);
    bump(grand, '*', v);
  }
  const val = (m: Map<string, Acc>, k: string) => {
    const a = m.get(k);
    return a ? mz.val(a) : null;
  };
  const cmpKey = (a: string, b: string) => (a === BLANK ? 1 : b === BLANK ? -1 : a.localeCompare(b, undefined, { numeric: true }));
  const colKeys = [...colSet].sort(cmpKey);
  let rowKeys = [...rowSet.values()];
  if (sortBy === 'value' && rowDims.length) {
    const firstTotal = (k: string) => val(subs, k + SEP + '*') ?? -Infinity;
    rowKeys.sort((a, b) => {
      for (let i = 0; i < a.length; i++) {
        if (a[i] === b[i]) continue;
        if (i === 0) {
          if (rowDims[0].ordered) return cmpKey(a[0], b[0]);
          return firstTotal(b[0]) - firstTotal(a[0]);
        }
        if (rowDims[i].ordered) return cmpKey(a[i], b[i]);
        const va = val(cells, a.join(SEP) + SEP + SEP + '*') ?? -Infinity;
        const vb = val(cells, b.join(SEP) + SEP + SEP + '*') ?? -Infinity;
        return vb - va;
      }
      return 0;
    });
  } else {
    rowKeys = rowKeys.sort((a, b) => {
      for (let i = 0; i < a.length; i++) {
        const c = cmpKey(a[i], b[i]);
        if (c) return c;
      }
      return 0;
    });
  }
  return {
    rowKeys,
    colKeys,
    cell: (rk, ck) => val(cells, rk.join(SEP) + SEP + SEP + (ck ?? '*')),
    sub: (first, ck) => val(subs, first + SEP + (ck ?? '*')),
    grand: (ck) => val(grand, ck ?? '*'),
  };
}

/* ------------------------------------------------------------- defaults */

const MEASURE_TIERS = [
  /revenue|sales|turnover|amount|amt|net\s*value|gross|invoice\s*value|value|total/i,
  /profit|margin|cost|spend|budget|balance|expense/i,
  /qty|quantity|units|volume|count|pcs/i,
];
const DIM_HINT = /region|zone|state|city|country|category|segment|product|item|brand|channel|customer|client|vendor|supplier|department|dept|branch|type|status|team|sales\s*person|rep|plant|location|class|group|month|quarter/i;

export function pickMeasure(ds: Dataset): MeasureId {
  const nums = ds.columns.filter((c) => c.type === 'number' && !/price|rate|%|percent|discount/i.test(c.name));
  const pool = nums.length ? nums : ds.columns.filter((c) => c.type === 'number');
  if (!pool.length) return 'count';
  for (const re of MEASURE_TIERS) {
    const hit = pool.find((c) => re.test(c.name));
    if (hit) return `m:${hit.index}`;
  }
  return `m:${pool[0].index}`;
}

/** Good grouping columns: few-to-moderate distinct values, mostly filled. */
export function pickDims(ds: Dataset, max = 4): DimId[] {
  const n = ds.rows.length || 1;
  const scored = ds.columns
    .filter((c) => c.type === 'string' && c.cardinality >= 2 && c.cardinality <= Math.max(60, n * 0.2) && c.cardinality < n * 0.9 + 1 && c.empty / n < 0.5)
    .map((c) => ({ c, score: (DIM_HINT.test(c.name) ? 100 : 0) + (c.cardinality <= 12 ? 30 : c.cardinality <= 40 ? 15 : 0) - c.empty / n * 50 - c.index * 0.5 }))
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((x) => `c:${x.c.index}`);
}

export function pickDateCol(ds: Dataset): number | null {
  const d = ds.columns.filter((c) => c.type === 'date').sort((a, b) => a.empty - b.empty || a.index - b.index)[0];
  return d ? d.index : null;
}

export function dateExtent(ds: Dataset, col: number, rows: Row[] = ds.rows): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rows) {
    const v = r[col];
    if (typeof v === 'number') {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return lo === Infinity ? null : [lo, hi];
}

/** Picks a time bucket that gives a readable number of points for the span. */
export function autoBucket(span: [number, number] | null): DateBucket {
  if (!span) return 'month';
  const days = (span[1] - span[0]) / 86400000;
  if (days <= 62) return 'day';
  if (days <= 180) return 'week';
  if (days <= 365 * 6) return 'month';
  return 'quarter';
}

export function columnByIndex(ds: Dataset, i: number): Column | undefined {
  return ds.columns[i];
}
