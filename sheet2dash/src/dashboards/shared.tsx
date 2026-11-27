import { useMemo, useRef, useState, useEffect } from 'react';
import { AGG_LABEL, applyFilters, dateExtent, getDim, getMeasure, groupAcc, keyFn, keyLabel, listDims, listMeasures, measureTitle } from '../lib/engine';
import { fmtDate, fmtMeasure, fromInputDate, toInputDate } from '../lib/format';
import type { Agg, Dataset, DateRange, DimId, Filters, Measure, Row } from '../lib/types';
import { AddMenu, Button, Icon, MultiSelect, Select } from '../components/ui';
import type { Option } from '../components/ui';
import type { CommonState } from './state';
import { useDash } from '../components/DashContext';

/** Values for one dimension with counts that respect every *other* filter (cascading slicers). */
export function useOptions(ds: Dataset, dimId: DimId, filters: Filters, range: DateRange | null): Option[] {
  return useMemo(() => {
    const dim = getDim(ds, dimId);
    if (!dim) return [];
    const rowsOthers = applyFilters(ds, filters, range, dimId);
    const all = groupAcc(ds.rows, keyFn(dim), { get: () => 1, distinct: false, countRows: true, agg: 'count', val: (a) => a.rows });
    const live = groupAcc(rowsOthers, keyFn(dim), { get: () => 1, distinct: false, countRows: true, agg: 'count', val: (a) => a.rows });
    const list = [...all.keys()].map((k) => ({ key: k, label: keyLabel(dim, k), count: live.get(k)?.rows ?? 0 }));
    if (dim.ordered) list.sort((a, b) => (a.key < b.key ? -1 : 1));
    else list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    return list;
  }, [ds, dimId, filters, range]);
}

export function aggOptionsFor(m: Measure): { value: Agg; label: string }[] {
  if (m.col === null) return [{ value: 'count', label: 'Count' }];
  return (['sum', 'avg', 'min', 'max', 'count', 'distinct'] as Agg[]).map((a) => ({ value: a, label: AGG_LABEL[a] }));
}

export function MeasurePicker<S extends CommonState>({ ds, state, set, which = 'measure' }: { ds: Dataset; state: S; set: (p: Partial<S>) => void; which?: 'measure' }) {
  const measures = listMeasures(ds);
  const m = getMeasure(ds, state[which]);
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Select ariaLabel="Measure" className="!h-8 min-w-0 !w-auto max-w-[200px] flex-1 text-xs" value={state.measure} onChange={(v) => set({ measure: v, agg: v === 'count' ? 'count' : state.agg === 'count' && state.measure === 'count' ? 'sum' : state.agg } as Partial<S>)} options={measures.map((x) => ({ value: x.id, label: x.label }))} />
      {m.col !== null && <Select ariaLabel="Aggregation" className="!h-8 !w-auto max-w-[120px] shrink-0 text-xs" value={state.agg} onChange={(v) => set({ agg: v } as Partial<S>)} options={aggOptionsFor(m)} />}
    </div>
  );
}

function FilterChip({ ds, id, state, set }: { ds: Dataset; id: DimId; state: CommonState; set: (p: Partial<CommonState>) => void }) {
  const opts = useOptions(ds, id, state.filters, state.range);
  const dim = getDim(ds, id);
  if (!dim) return null;
  return (
    <MultiSelect
      label={dim.label}
      options={opts}
      selected={state.filters[id] ?? []}
      onChange={(keys) => set({ filters: { ...state.filters, [id]: keys } })}
      onRemove={() => {
        const f = { ...state.filters };
        delete f[id];
        set({ filterDims: state.filterDims.filter((d) => d !== id), filters: f });
      }}
    />
  );
}

/** One filter row above everything it scopes. */
export function FilterBar<S extends CommonState>({ ds, state, set, showDims = true }: { ds: Dataset; state: S; set: (p: Partial<S>) => void; showDims?: boolean }) {
  const setC = set as (p: Partial<CommonState>) => void;
  const dims = listDims(ds).filter((d) => !state.filterDims.includes(d.id) && (!d.bucket || ['year', 'quarter', 'month', 'weekday'].includes(d.bucket)));
  const active = Object.values(state.filters).some((v) => v && v.length) || (state.range && (state.range.from !== null || state.range.to !== null));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Icon name="filter" className="h-4 w-4 text-ink2" />
      {state.range && <DateRangeControl ds={ds} range={state.range} onChange={(range) => setC({ range })} />}
      {showDims && state.filterDims.map((id) => <FilterChip key={id} ds={ds} id={id} state={state} set={setC} />)}
      {showDims && <AddMenu label="Add filter" items={dims.map((d) => ({ id: d.id, label: d.label }))} onPick={(id) => setC({ filterDims: [...state.filterDims, id] })} />}
      {active && (
        <Button size="sm" variant="ghost" onClick={() => setC({ filters: {}, range: state.range ? { ...state.range, from: null, to: null } : null })}>
          Clear all
        </Button>
      )}
    </div>
  );
}

export function DateRangeControl({ ds, range, onChange }: { ds: Dataset; range: DateRange; onChange: (r: DateRange) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const ext = useMemo(() => dateExtent(ds, range.col), [ds, range.col]);
  const dateCols = ds.columns.filter((c) => c.type === 'date');
  if (!ext) return null;
  const DAY = 86400000;
  const maxD = ext[1];
  const yEnd = new Date(maxD).getUTCFullYear();
  const presets: { label: string; from: number | null; to: number | null }[] = [
    { label: 'All dates', from: null, to: null },
    { label: 'Last 30 days', from: maxD - 29 * DAY, to: null },
    { label: 'Last 90 days', from: maxD - 89 * DAY, to: null },
    { label: 'Last 12 months', from: Date.UTC(new Date(maxD).getUTCFullYear() - 1, new Date(maxD).getUTCMonth() + 1, 1), to: null },
    { label: `Year ${yEnd}`, from: Date.UTC(yEnd, 0, 1), to: Date.UTC(yEnd, 11, 31, 23, 59, 59) },
    { label: `FY ${yEnd - (new Date(maxD).getUTCMonth() < 3 ? 1 : 0)}-${String((yEnd - (new Date(maxD).getUTCMonth() < 3 ? 1 : 0) + 1) % 100).padStart(2, '0')}`, from: Date.UTC(yEnd - (new Date(maxD).getUTCMonth() < 3 ? 1 : 0), 3, 1), to: Date.UTC(yEnd - (new Date(maxD).getUTCMonth() < 3 ? 1 : 0) + 1, 2, 31, 23, 59, 59) },
  ];
  const isAll = range.from === null && range.to === null;
  const current = presets.find((p) => p.from === range.from && p.to === range.to);
  const summary = isAll ? 'All dates' : current ? current.label : `${fmtDate(range.from ?? ext[0])} – ${fmtDate(range.to ?? ext[1])}`;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs ${isAll ? 'border-black/10 bg-white dark:border-white/15 dark:bg-[#222]' : 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-900/40'}`} aria-expanded={open}>
        <span className="text-ink2 dark:text-[#9c9c9c]">{ds.columns[range.col].name}:</span>
        <span className="font-medium text-ink dark:text-white">{summary}</span>
        <Icon name="chevron" className="h-3.5 w-3.5 text-ink2" />
      </button>
      {open && (
        <div className="absolute left-0 top-9 z-40 w-64 rounded-xl border border-black/10 bg-white p-1.5 shadow-xl dark:border-white/15 dark:bg-[#1f1f1f]">
          {dateCols.length > 1 && (
            <div className="px-1.5 pb-1.5">
              <Select ariaLabel="Date column" className="!h-7 text-xs" value={String(range.col)} onChange={(v) => onChange({ col: Number(v), from: null, to: null })} options={dateCols.map((c) => ({ value: String(c.index), label: c.name }))} />
            </div>
          )}
          {presets.map((p) => {
            const on = p.from === range.from && p.to === range.to;
            return (
              <button key={p.label} type="button" onClick={() => (onChange({ ...range, from: p.from, to: p.to }), setOpen(false))} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-ink hover:bg-black/[0.04] dark:text-[#efefef] dark:hover:bg-white/5">
                <span className={on ? 'font-semibold' : ''}>{p.label}</span>
                {on && <Icon name="check" className="h-4 w-4 text-brand-600" />}
              </button>
            );
          })}
          <div className="mt-1 border-t border-black/10 px-2 pb-1 pt-2 dark:border-white/10">
            <div className="mb-1 text-[11px] font-medium text-ink2">Custom range</div>
            <div className="flex items-center gap-1">
              <input type="date" aria-label="From" className="h-7 min-w-0 flex-1 rounded-md border border-black/10 px-1 text-[11px] dark:border-white/15 dark:bg-[#222] dark:text-white" min={toInputDate(ext[0])} max={toInputDate(ext[1])} value={toInputDate(range.from ?? ext[0])} onChange={(e) => onChange({ ...range, from: fromInputDate(e.target.value) })} />
              <span className="text-ink2">–</span>
              <input type="date" aria-label="To" className="h-7 min-w-0 flex-1 rounded-md border border-black/10 px-1 text-[11px] dark:border-white/15 dark:bg-[#222] dark:text-white" min={toInputDate(ext[0])} max={toInputDate(ext[1])} value={toInputDate(range.to ?? ext[1])} onChange={(e) => onChange({ ...range, to: fromInputDate(e.target.value, true) })} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Human-readable list of active filters, for export headers. */
export function filtersText(ds: Dataset, state: CommonState): string[] {
  const out: string[] = [];
  if (state.range && (state.range.from !== null || state.range.to !== null)) {
    const ext = dateExtent(ds, state.range.col);
    out.push(`${ds.columns[state.range.col].name}: ${fmtDate(state.range.from ?? ext?.[0])} – ${fmtDate(state.range.to ?? ext?.[1])}`);
  }
  for (const [id, keys] of Object.entries(state.filters)) {
    if (!keys?.length) continue;
    const dim = getDim(ds, id);
    if (!dim) continue;
    const labels = keys.map((k) => keyLabel(dim, k));
    out.push(`${dim.label}: ${labels.length > 6 ? `${labels.slice(0, 6).join(', ')} +${labels.length - 6} more` : labels.join(', ')}`);
  }
  return out;
}

/** Toggle one key in a filter (used by chart clicks = cross-filtering). */
export function toggleFilter(filters: Filters, id: DimId, key: string): Filters {
  const cur = new Set(filters[id] ?? []);
  if (cur.has(key)) cur.delete(key);
  else cur.add(key);
  return { ...filters, [id]: [...cur] };
}

export function useMeasure(ds: Dataset, state: CommonState) {
  const m = useMemo(() => getMeasure(ds, state.measure), [ds, state.measure]);
  const agg: Agg = m.col === null ? 'count' : state.agg;
  return useMemo(
    () => ({
      m,
      agg,
      title: measureTitle(m, agg),
      fmt: (v: number | null) => fmtMeasure(v, m, agg),
      fmtC: (v: number | null) => fmtMeasure(v, m, agg, { compact: true }),
    }),
    [m, agg],
  );
}

export function useFiltered(ds: Dataset, state: CommonState): Row[] {
  return useMemo(() => applyFilters(ds, state.filters, state.range), [ds, state.filters, state.range]);
}

/** Raw rows -> table columns with formatted values. */
export function rawTable(ds: Dataset) {
  return ds.columns.map((c) => ({
    key: String(c.index),
    label: c.name,
    align: c.type === 'number' ? ('right' as const) : ('left' as const),
    render: (v: unknown) => {
      if (v === null || v === undefined) return '';
      if (c.type === 'date') return fmtDate(v as number);
      if (c.type === 'number') return fmtMeasure(v as number, { id: '', label: c.name, col: c.index, currency: c.currency, percent: c.percent }, 'sum');
      return String(v);
    },
  }));
}

export function DashHeader({ title, onTitle, children }: { title: string; onTitle: (t: string) => void; children?: React.ReactNode }) {
  const { theme, setTheme } = useDash();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <input value={title} onChange={(e) => onTitle(e.target.value)} aria-label="Dashboard title" className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-xl font-semibold tracking-tight text-ink outline-none hover:bg-black/[0.03] focus:bg-white focus:ring-2 focus:ring-brand-100 dark:text-white dark:hover:bg-white/5 dark:focus:bg-[#222]" />
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <Button size="sm" variant="ghost" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle dark mode">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </Button>
      </div>
    </div>
  );
}
