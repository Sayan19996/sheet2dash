import { useEffect, useMemo, useState } from 'react';
import { DATE_BUCKETS, BUCKET_LABEL, applyFilters, getDim, grouped, listDims, measurer, total, dateExtent } from '../lib/engine';
import { excelNumFmt, fmtPct } from '../lib/format';
import { barOption, lineOption } from '../lib/charts';
import type { Dataset, Dim, DateBucket } from '../lib/types';
import { Chart } from '../components/Chart';
import { AddMenu, Button, Card, CheckList, DataTable, Icon, Kpi, Select } from '../components/ui';
import { useDash } from '../components/DashContext';
import type { SlicerState } from './state';
import { DashHeader, DateRangeControl, MeasurePicker, filtersText, rawTable, toggleFilter, useFiltered, useMeasure, useOptions } from './shared';

function Slicer({ ds, id, state, set, onRemove }: { ds: Dataset; id: string; state: SlicerState; set: (p: Partial<SlicerState>) => void; onRemove: () => void }) {
  const opts = useOptions(ds, id, state.filters, state.range);
  const dim = getDim(ds, id);
  const [open, setOpen] = useState(true);
  if (!dim) return null;
  const sel = state.filters[id] ?? [];
  return (
    <div className="rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#191919]">
      <div className="flex items-center justify-between px-3 py-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink dark:text-white" aria-expanded={open}>
          <Icon name="chevron" className={`h-3.5 w-3.5 shrink-0 transition ${open ? '' : '-rotate-90'}`} />
          <span className="truncate">{dim.label}</span>
          {sel.length > 0 && <span className="rounded-full bg-brand-700 px-1.5 text-[10px] font-semibold text-white">{sel.length}</span>}
        </button>
        <button type="button" onClick={onRemove} className="rounded p-0.5 text-ink2 hover:bg-black/5 dark:hover:bg-white/10" aria-label={`Remove ${dim.label} slicer`}>
          <Icon name="x" className="h-3 w-3" />
        </button>
      </div>
      {open && (
        <div className="px-2 pb-2">
          <CheckList options={opts} selected={sel} onChange={(keys) => set({ filters: { ...state.filters, [id]: keys } })} maxHeight={200} />
        </div>
      )}
    </div>
  );
}

export function SlicerDashboard({ ds, state, set }: { ds: Dataset; state: SlicerState; set: (p: Partial<SlicerState>) => void }) {
  const { tokens: t, onModel, preview } = useDash();
  const rows = useFiltered(ds, state);
  const { m, agg, title, fmt, fmtC } = useMeasure(ds, state);
  const mz = useMemo(() => measurer(m, agg), [m, agg]);
  const allDims = useMemo(() => listDims(ds), [ds]);
  const chartDims = useMemo(() => state.charts.map((id) => getDim(ds, id)).filter((d): d is Dim => !!d), [ds, state.charts]);
  const dateCol = state.range?.col ?? null;

  const totalAll = useMemo(() => total(ds.rows, mz), [ds, mz]);
  const totalNow = useMemo(() => total(rows, mz), [rows, mz]);
  const avgPerRow = m.col !== null && agg === 'sum' && rows.length ? (totalNow ?? 0) / rows.length : null;
  const firstDim = chartDims[0];
  const distinctFirst = useMemo(() => (firstDim ? new Set(grouped(rows, firstDim, measurer({ id: 'count', label: '', col: null }, 'count')).map((b) => b.key)).size : 0), [rows, firstDim]);

  // One series per chart -> one color; selection is shown by muting the rest.
  const breakdowns = useMemo(
    () =>
      chartDims.map((d) => {
        // Like Excel/Power BI slicers: a chart ignores its own filter and highlights the selection instead,
        // so you can keep clicking bars to add or remove values.
        const base = state.filters[d.id]?.length ? applyFilters(ds, state.filters, state.range, d.id) : rows;
        const now = grouped(base, d, mz, { top: d.ordered ? undefined : 13 });
        // Bars show the top 12; the folded tail is reported in the subtitle instead of a giant "Other" bar.
        return { dim: d, buckets: now.filter((b) => !b.other), other: now.find((b) => b.other) };
      }),
    [chartDims, rows, mz, ds, state.filters, state.range],
  );
  const chartOpts = useMemo(
    () =>
      breakdowns.map(({ dim, buckets }) =>
        barOption({ items: buckets.map((b) => ({ key: b.key, label: b.label, value: b.value })), t, fmt: fmtC, horizontal: !dim.ordered, name: title, selected: state.filters[dim.id] }),
      ),
    [breakdowns, t, fmtC, title, state.filters],
  );

  const trend = useMemo(() => {
    if (dateCol === null) return null;
    const dim: Dim = { id: `d:${dateCol}:${state.bucket}`, label: '', col: dateCol, bucket: state.bucket, ordered: true };
    const b = grouped(rows, dim, mz).filter((x) => x.key !== '(blank)');
    return { b, opt: lineOption({ labels: b.map((x) => x.label), series: [{ name: title, data: b.map((x) => x.value), color: t.series[0], area: true }], t, fmt: fmtC, zoom: b.length > 40 }) };
  }, [dateCol, state.bucket, rows, mz, t, fmtC, title]);

  const cols = useMemo(() => rawTable(ds), [ds]);

  useEffect(() => {
    onModel({
      title: state.title,
      subtitle: `Slicer dashboard · ${title}`,
      filtersText: filtersText(ds, state),
      kpis: [
        { label: title, value: fmt(totalNow), raw: totalNow, note: totalAll && (agg === 'sum' || agg === 'count') ? `${fmtPct((totalNow ?? 0) / totalAll)} of total` : undefined },
        { label: 'Rows', value: rows.length.toLocaleString('en-IN'), raw: rows.length },
        ...(avgPerRow !== null ? [{ label: `Average ${m.label} per row`, value: fmt(avgPerRow), raw: avgPerRow }] : []),
        ...(firstDim ? [{ label: `${firstDim.label} count`, value: distinctFirst.toLocaleString('en-IN'), raw: distinctFirst }] : []),
      ],
      tables: [
        ...breakdowns.map(({ dim, buckets, other }) => ({
          name: `By ${dim.label}`.slice(0, 31),
          headers: [dim.label, title, 'Share', 'Rows'],
          kinds: ['text', 'number', 'percent', 'number'] as ('text' | 'number' | 'percent')[],
          rows: [...buckets, ...(other ? [other] : [])].map((b) => [b.label, b.value, totalNow && (agg === 'sum' || agg === 'count') ? (b.value ?? 0) / totalNow : null, b.rows]),
          numFmt: excelNumFmt(m, agg),
        })),
        ...(trend ? [{ name: 'Trend', headers: [BUCKET_LABEL[state.bucket], title], kinds: ['text', 'number'] as ('text' | 'number')[], rows: trend.b.map((x) => [x.label, x.value]), numFmt: excelNumFmt(m, agg) }] : []),
      ],
      charts: [...(trend ? [{ id: 'slicer-trend', title: `${title} over time` }] : []), ...breakdowns.map(({ dim }, i) => ({ id: `slicer-c${i}`, title: `${title} by ${dim.label}` }))],
      rows,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, breakdowns, trend, state, totalNow]);

  const activeChips = Object.entries(state.filters).filter(([, v]) => v?.length);
  const span = dateCol !== null ? dateExtent(ds, dateCol) : null;

  return (
    <div className="space-y-4">
      <DashHeader title={state.title} onTitle={(title) => set({ title })}>
        <MeasurePicker ds={ds} state={state} set={set} />
      </DashHeader>

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <aside className="no-print space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-1 scroll-thin">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink dark:text-white">Slicers</h3>
            <AddMenu label="Add" items={allDims.filter((d) => !state.filterDims.includes(d.id) && (!d.bucket || ['year', 'quarter', 'month', 'weekday', 'monthname'].includes(d.bucket))).map((d) => ({ id: d.id, label: d.label }))} onPick={(id) => set({ filterDims: [...state.filterDims, id] })} />
          </div>
          {state.range && span && (
            <div className="rounded-xl border border-black/10 bg-white p-2 dark:border-white/10 dark:bg-[#191919]">
              <DateRangeControl ds={ds} range={state.range} onChange={(range) => set({ range })} />
            </div>
          )}
          {state.filterDims.map((id) => (
            <Slicer
              key={id}
              ds={ds}
              id={id}
              state={state}
              set={set}
              onRemove={() => {
                const f = { ...state.filters };
                delete f[id];
                set({ filterDims: state.filterDims.filter((x) => x !== id), filters: f });
              }}
            />
          ))}
          {state.filterDims.length === 0 && <p className="text-xs text-ink2">Add a slicer to filter every chart at once.</p>}
        </aside>

        <div className="min-w-0 space-y-4">
          {(activeChips.length > 0 || (state.range && (state.range.from !== null || state.range.to !== null))) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {filtersText(ds, state).map((txt) => (
                <span key={txt} className="max-w-full truncate rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-900 dark:bg-brand-900/40 dark:text-brand-100">
                  {txt}
                </span>
              ))}
              <Button size="sm" variant="ghost" onClick={() => set({ filters: {}, range: state.range ? { ...state.range, from: null, to: null } : null })}>
                Clear all
              </Button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi label={title} value={fmtC(totalNow)} note={totalAll && rows.length !== ds.rows.length && (agg === 'sum' || agg === 'count') ? `${fmtPct((totalNow ?? 0) / totalAll)} of all data` : fmt(totalNow)} />
            <Kpi label="Rows" value={rows.length.toLocaleString('en-IN')} note={rows.length !== ds.rows.length ? `of ${ds.rows.length.toLocaleString('en-IN')}` : 'no filters'} />
            {avgPerRow !== null ? <Kpi label={`Avg ${m.label} per row`} value={fmtC(avgPerRow)} /> : <Kpi label="Filters active" value={String(activeChips.length)} />}
            {firstDim && <Kpi label={`${firstDim.label} in view`} value={distinctFirst.toLocaleString('en-IN')} />}
          </div>

          {trend && (
            <Card
              title={`${title} over time`}
              subtitle={ds.columns[dateCol!].name}
              actions={<Select ariaLabel="Time grain" className="!h-7 !w-auto text-xs" value={state.bucket} onChange={(v) => set({ bucket: v as DateBucket })} options={DATE_BUCKETS.filter((b) => !['weekday', 'monthname'].includes(b)).map((b) => ({ value: b, label: BUCKET_LABEL[b] }))} />}
            >
              <Chart id="slicer-trend" option={trend.opt} height={trend.b.length > 40 ? 300 : 260} ariaLabel={`Line chart of ${title} over time`} />
            </Card>
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            {breakdowns.map(({ dim, buckets, other }, i) => (
              <Card
                key={dim.id}
                title={`${title} by ${dim.label}`}
                subtitle={dim.ordered ? undefined : `Click a bar to slice${other ? ` · top ${buckets.length} shown, ${other.label.replace('Other', 'other')}: ${fmtC(other.value)}` : ''}`}
                className={breakdowns.length % 2 === 1 && i === breakdowns.length - 1 ? 'xl:col-span-2' : ''}
                actions={
                  <Select
                    ariaLabel="Chart dimension"
                    className="!h-7 !w-auto max-w-[160px] text-xs"
                    value={dim.id}
                    onChange={(v) => set({ charts: state.charts.map((c, k) => (k === i ? v : c)) })}
                    options={allDims.filter((d) => d.id === dim.id || !state.charts.includes(d.id)).map((d) => ({ value: d.id, label: d.label }))}
                  />
                }
              >
                <Chart
                  id={`slicer-c${i}`}
                  option={chartOpts[i]}
                  height={dim.ordered ? 260 : Math.max(220, buckets.length * 26 + 30)}
                  ariaLabel={`Bar chart of ${title} by ${dim.label}`}
                  onClick={
                    dim.ordered
                      ? undefined
                      : (p) => {
                          const b = buckets[p.dataIndex];
                          if (!b || b.other) return;
                          set({ filters: toggleFilter(state.filters, dim.id, b.key), filterDims: state.filterDims.includes(dim.id) ? state.filterDims : [...state.filterDims, dim.id] });
                        }
                  }
                />
              </Card>
            ))}
          </div>

          <Card title="Rows in view" subtitle="Sortable · searchable">
            <DataTable columns={cols} rows={rows} maxRows={preview ? 100 : undefined} />
          </Card>
        </div>
      </div>
    </div>
  );
}
