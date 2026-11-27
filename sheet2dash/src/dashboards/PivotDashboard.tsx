import { useEffect, useMemo } from 'react';
import { BLANK, getDim, grouped, keyLabel, listDims, measurer, pivot, total } from '../lib/engine';
import { fmtPct, excelNumFmt } from '../lib/format';
import { barOption, stackedOption } from '../lib/charts';
import type { Dataset, Dim, ExportTable } from '../lib/types';
import { Chart } from '../components/Chart';
import { Card, Field, Icon, Kpi, Segmented, Select } from '../components/ui';
import { useDash } from '../components/DashContext';
import type { PivotState } from './state';
import { DashHeader, FilterBar, MeasurePicker, filtersText, toggleFilter, useFiltered, useMeasure } from './shared';

const MAX_COLS = 24;

export function PivotDashboard({ ds, state, set }: { ds: Dataset; state: PivotState; set: (p: Partial<PivotState>) => void }) {
  const { tokens: t, onModel, preview } = useDash();
  const rows = useFiltered(ds, state);
  const { m, agg, title, fmt, fmtC } = useMeasure(ds, state);
  const mz = useMemo(() => measurer(m, agg), [m, agg]);
  const allDims = useMemo(() => listDims(ds), [ds]);
  const rowDims = useMemo(() => state.rows.map((id) => getDim(ds, id)).filter((d): d is Dim => !!d), [ds, state.rows]);
  const colDim = useMemo(() => (state.col ? (getDim(ds, state.col) ?? null) : null), [ds, state.col]);

  const pv = useMemo(() => pivot(rows, rowDims, colDim, mz, state.sortBy), [rows, rowDims, colDim, mz, state.sortBy]);
  const colKeys = pv.colKeys.slice(0, MAX_COLS);
  const tooManyCols = pv.colKeys.length > MAX_COLS;
  const grand = pv.grand(null);

  const show = (v: number | null, rowTotal: number | null, colTotal: number | null): string => {
    if (state.showAs === 'value') return fmt(v);
    const base = state.showAs === 'row' ? rowTotal : state.showAs === 'col' ? colTotal : grand;
    return v === null || !base ? '–' : fmtPct(v / base);
  };
  const ratio = (v: number | null, rowTotal: number | null, colTotal: number | null) => {
    if (v === null) return null;
    if (state.showAs === 'value') return v;
    const base = state.showAs === 'row' ? rowTotal : state.showAs === 'col' ? colTotal : grand;
    return base ? v / base : null;
  };

  // Heat scale across body cells
  const [lo, hi] = useMemo(() => {
    let a = Infinity;
    let b = -Infinity;
    for (const rk of pv.rowKeys) {
      for (const ck of colDim ? colKeys : [null]) {
        const v = ratio(pv.cell(rk, ck), pv.cell(rk, null), pv.grand(ck));
        if (v !== null) {
          if (v < a) a = v;
          if (v > b) b = v;
        }
      }
    }
    return [a, b];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pv, colKeys.join(), state.showAs]);
  const heatBg = (v: number | null) => {
    if (!state.heat || v === null || hi === lo) return undefined;
    const f = (v - lo) / (hi - lo);
    const i = Math.min(t.seq.length - 3, Math.floor(f * (t.seq.length - 2)));
    return t.name === 'light' ? `${t.seq[i]}${f < 0.15 ? '55' : 'bb'}` : `${t.seq[i + 1]}cc`;
  };

  // Display rows: optional subtotal rows per first-level group
  type DRow = { kind: 'row'; key: string[] } | { kind: 'sub'; first: string; count: number };
  const display = useMemo(() => {
    const out: DRow[] = [];
    const collapsed = new Set(state.collapsed);
    const withSub = state.subtotals && rowDims.length > 1;
    let i = 0;
    while (i < pv.rowKeys.length) {
      const first = pv.rowKeys[i][0];
      let j = i;
      while (j < pv.rowKeys.length && pv.rowKeys[j][0] === first) j++;
      if (withSub) out.push({ kind: 'sub', first, count: j - i });
      if (!withSub || !collapsed.has(first)) for (let k = i; k < j; k++) out.push({ kind: 'row', key: pv.rowKeys[k] });
      i = j;
    }
    return out;
  }, [pv, state.collapsed, state.subtotals, rowDims.length]);
  const MAX_PREVIEW_ROWS = 400;
  const shownRows = display.slice(0, MAX_PREVIEW_ROWS);

  // Charts
  const firstDim = rowDims[0];
  const byFirstAll = useMemo(() => (firstDim ? grouped(rows, firstDim, mz, { top: firstDim.ordered ? undefined : 16 }) : []), [rows, firstDim, mz]);
  const byFirst = useMemo(() => byFirstAll.filter((b) => !b.other), [byFirstAll]);
  const firstOther = byFirstAll.find((b) => b.other);
  const colorOrder = useMemo(() => (colDim ? grouped(ds.rows, colDim, mz, { top: 8 }).map((b) => b.key) : []), [ds, colDim, mz]);
  const chart1 = useMemo(
    () => (firstDim ? barOption({ items: byFirst.map((b) => ({ key: b.key, label: b.label, value: b.value })), t, fmt: fmtC, horizontal: !firstDim.ordered, name: title, selected: state.filters[firstDim.id] }) : null),
    [byFirst, t, fmtC, firstDim, title, state.filters],
  );
  const chart2 = useMemo(() => {
    if (!firstDim || !colDim) return null;
    const cats = byFirst.filter((b) => !b.other).slice(0, 12);
    const top = colorOrder.filter((k) => k !== '__other__').slice(0, 7);
    const otherKeys = pv.colKeys.filter((k) => !top.includes(k));
    const series = top
      .filter((k) => pv.colKeys.includes(k))
      .map((ck, i) => ({ name: keyLabel(colDim, ck), color: t.series[i], data: cats.map((c) => pv.sub(c.key, ck) ?? (rowDims.length === 1 ? pv.cell([c.key], ck) : null)) }));
    if (otherKeys.length && (agg === 'sum' || agg === 'count')) {
      series.push({ name: `Other ${colDim.label} (${otherKeys.length})`, color: t.muted, data: cats.map((c) => otherKeys.reduce((s, k) => s + (pv.sub(c.key, k) ?? (rowDims.length === 1 ? pv.cell([c.key], k) : 0) ?? 0), 0)) });
    }
    const stack = agg === 'sum' || agg === 'count';
    const labels = cats.map((c) => c.label);
    return stackedOption({ categories: labels, series, t, fmt: fmtC, horizontal: !firstDim.ordered, stack });
  }, [byFirst, colDim, colorOrder, pv, t, fmtC, agg, firstDim, rowDims.length]);

  const top = byFirst.find((b) => !b.other);
  const groupsCount = rowDims.length ? new Set(pv.rowKeys.map((k) => k[0])).size : 0;
  const totalAll = useMemo(() => total(ds.rows, mz), [ds, mz]);

  // Export model
  useEffect(() => {
    const headers = [...rowDims.map((d) => d.label), ...(colDim ? colKeys.map((k) => keyLabel(colDim, k)) : []), colDim ? 'Grand total' : title];
    const kinds: ExportTable['kinds'] = [...rowDims.map(() => 'text' as const), ...(colDim ? colKeys.map(() => (state.showAs === 'value' ? 'number' : 'percent') as 'number' | 'percent') : []), state.showAs === 'value' ? 'number' : 'percent'];
    const outRows: (string | number | null)[][] = [];
    const totals: number[] = [];
    const withSub = state.subtotals && rowDims.length > 1;
    let lastFirst: string | null = null;
    for (const rk of pv.rowKeys) {
      if (withSub && rk[0] !== lastFirst) {
        lastFirst = rk[0];
        totals.push(outRows.length);
        outRows.push([`${keyLabel(rowDims[0], rk[0])} total`, ...rowDims.slice(1).map(() => ''), ...(colDim ? colKeys.map((ck) => ratio(pv.sub(rk[0], ck), pv.sub(rk[0], null), pv.grand(ck))) : []), ratio(pv.sub(rk[0], null), pv.sub(rk[0], null), grand)]);
      }
      outRows.push([...rk.map((k, i) => keyLabel(rowDims[i], k)), ...(colDim ? colKeys.map((ck) => ratio(pv.cell(rk, ck), pv.cell(rk, null), pv.grand(ck))) : []), ratio(pv.cell(rk, null), pv.cell(rk, null), grand)]);
    }
    totals.push(outRows.length);
    outRows.push(['Grand total', ...rowDims.slice(1).map(() => ''), ...(colDim ? colKeys.map((ck) => ratio(pv.grand(ck), grand, pv.grand(ck))) : []), ratio(grand, grand, grand)]);
    onModel({
      title: state.title,
      subtitle: `Pivot of ${title}${rowDims.length ? ` by ${rowDims.map((d) => d.label).join(' › ')}` : ''}${colDim ? ` across ${colDim.label}` : ''}`,
      filtersText: filtersText(ds, state),
      kpis: [
        { label: title, value: fmt(grand), raw: grand },
        { label: 'Rows in view', value: rows.length.toLocaleString('en-IN'), raw: rows.length },
        { label: `${firstDim?.label ?? 'Groups'}`, value: groupsCount.toLocaleString('en-IN'), raw: groupsCount },
        { label: `Top ${firstDim?.label ?? ''}`, value: top ? top.label : '–', raw: top?.value ?? null, note: top ? fmt(top.value) : undefined },
      ],
      tables: [{ name: 'Pivot', headers, kinds, rows: outRows, totalRows: totals, numFmt: excelNumFmt(m, agg) }],
      charts: [chart1 && { id: 'pivot-c1', title: `${title} by ${firstDim?.label}` }, chart2 && { id: 'pivot-c2', title: `${title} by ${firstDim?.label} and ${colDim?.label}` }].filter(Boolean) as { id: string; title: string }[],
      rows,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pv, state, rows, chart1, chart2]);

  const dimOpts = allDims.map((d) => ({ value: d.id, label: d.label }));
  const setRow = (i: number, v: string) => {
    const next = [...state.rows];
    if (v === '') next.splice(i, 1);
    else next[i] = v;
    set({ rows: next.filter((x, k) => next.indexOf(x) === k), collapsed: [] });
  };
  const toggleCollapse = (first: string) => {
    const s = new Set(state.collapsed);
    if (s.has(first)) s.delete(first);
    else s.add(first);
    set({ collapsed: [...s] });
  };
  const allCollapsed = state.subtotals && rowDims.length > 1 && state.collapsed.length >= groupsCount;

  const thCls = 'whitespace-nowrap px-3 py-2 text-xs font-semibold text-ink2 dark:text-[#9c9c9c]';
  const tdNum = 'tnum whitespace-nowrap px-3 py-1.5 text-right text-xs text-ink dark:text-[#e5e5e5]';

  return (
    <div className="space-y-4">
      <DashHeader title={state.title} onTitle={(title) => set({ title })} />
      <div className="no-print flex flex-wrap items-center gap-2">
        <FilterBar ds={ds} state={state} set={set} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card title="Pivot fields" className="h-fit lg:sticky lg:top-4">
          <div className="space-y-3">
            {[0, 1, 2].map((i) =>
              i <= state.rows.length ? (
                <Field key={i} label={i === 0 ? 'Rows' : `Then by`}>
                  <Select
                    ariaLabel={`Row field ${i + 1}`}
                    value={state.rows[i] ?? ''}
                    onChange={(v) => setRow(i, v)}
                    options={[{ value: '', label: i === 0 ? '(none)' : '(none)' }, ...dimOpts.filter((o) => o.value === state.rows[i] || !state.rows.includes(o.value))]}
                  />
                </Field>
              ) : null,
            )}
            <Field label="Columns">
              <Select ariaLabel="Column field" value={state.col ?? ''} onChange={(v) => set({ col: v || null })} options={[{ value: '', label: '(none)' }, ...dimOpts.filter((o) => !state.rows.includes(o.value))]} />
            </Field>
            <Field label="Values">
              <MeasurePicker ds={ds} state={state} set={set} />
            </Field>
            <Field label="Show values as">
              <Select
                ariaLabel="Show values as"
                value={state.showAs}
                onChange={(v) => set({ showAs: v })}
                options={[
                  { value: 'value', label: 'Values' },
                  { value: 'row', label: '% of row total' },
                  { value: 'col', label: '% of column total' },
                  { value: 'total', label: '% of grand total' },
                ]}
              />
            </Field>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink2">Sort rows</span>
              <Segmented value={state.sortBy} onChange={(v) => set({ sortBy: v })} options={[{ value: 'value', label: 'By value' }, { value: 'label', label: 'A → Z' }]} />
            </div>
            <label className="flex items-center justify-between text-xs text-ink2">
              Heatmap colors
              <input type="checkbox" checked={state.heat} onChange={(e) => set({ heat: e.target.checked })} className="accent-[#1757ac]" />
            </label>
            {rowDims.length > 1 && (
              <label className="flex items-center justify-between text-xs text-ink2">
                Subtotals
                <input type="checkbox" checked={state.subtotals} onChange={(e) => set({ subtotals: e.target.checked })} className="accent-[#1757ac]" />
              </label>
            )}
          </div>
        </Card>

        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Kpi label={title} value={fmtC(grand)} note={totalAll && grand !== null && rows.length !== ds.rows.length && (agg === 'sum' || agg === 'count') ? `${fmtPct(grand / totalAll)} of all data` : fmt(grand)} />
            <Kpi label="Rows in view" value={rows.length.toLocaleString('en-IN')} note={rows.length !== ds.rows.length ? `of ${ds.rows.length.toLocaleString('en-IN')}` : 'all rows'} />
            <Kpi label={firstDim ? `${firstDim.label} groups` : 'Groups'} value={groupsCount.toLocaleString('en-IN')} note={colDim ? `× ${pv.colKeys.length} ${colDim.label}` : undefined} />
            <Kpi label={`Top ${firstDim?.label ?? 'group'}`} value={top ? top.label : '–'} note={top && grand ? `${fmtC(top.value)} · ${agg === 'sum' || agg === 'count' ? fmtPct((top.value ?? 0) / grand) : ''}` : undefined} />
          </div>

          <Card
            title="Pivot table"
            subtitle={`${title}${state.showAs !== 'value' ? ' · shown as percentage' : ''}${tooManyCols ? ` · first ${MAX_COLS} of ${pv.colKeys.length} columns` : ''}`}
            actions={
              state.subtotals && rowDims.length > 1 ? (
                <button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => set({ collapsed: allCollapsed ? [] : [...new Set(pv.rowKeys.map((k) => k[0]))] })}>
                  {allCollapsed ? 'Expand all' : 'Collapse all'}
                </button>
              ) : undefined
            }
            pad={false}
          >
            {rowDims.length === 0 && !colDim ? (
              <p className="px-4 pb-4 text-sm text-ink2">Pick a Rows field to build the pivot.</p>
            ) : (
              <div className="scroll-thin max-h-[560px] overflow-auto border-t border-black/10 dark:border-white/10">
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 z-10 bg-[#f4f5f7] dark:bg-[#222]">
                    <tr>
                      {rowDims.map((d) => (
                        <th key={d.id} className={`${thCls} text-left`}>
                          {d.label}
                        </th>
                      ))}
                      {colDim && colKeys.map((ck) => <th key={ck} className={`${thCls} text-right`}>{keyLabel(colDim, ck)}</th>)}
                      <th className={`${thCls} text-right`}>{colDim ? 'Grand total' : title}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownRows.map((dr, idx) => {
                      if (dr.kind === 'sub') {
                        const open = !state.collapsed.includes(dr.first);
                        const rt = pv.sub(dr.first, null);
                        return (
                          <tr key={`s-${dr.first}`} className="border-t border-black/10 bg-black/[0.025] font-semibold dark:border-white/10 dark:bg-white/[0.04]">
                            <td colSpan={rowDims.length} className="px-3 py-1.5 text-xs text-ink dark:text-white">
                              <button type="button" onClick={() => toggleCollapse(dr.first)} className="inline-flex items-center gap-1">
                                <Icon name="chevron" className={`h-3.5 w-3.5 transition ${open ? '' : '-rotate-90'}`} />
                                {keyLabel(rowDims[0], dr.first)} <span className="font-normal text-ink2">({dr.count})</span>
                              </button>
                            </td>
                            {colDim && colKeys.map((ck) => <td key={ck} className={tdNum}>{show(pv.sub(dr.first, ck), rt, pv.grand(ck))}</td>)}
                            <td className={tdNum}>{show(rt, rt, grand)}</td>
                          </tr>
                        );
                      }
                      const rk = dr.key;
                      const rt = pv.cell(rk, null);
                      const prev = shownRows[idx - 1];
                      return (
                        <tr key={rk.join('|')} className="border-t border-black/[0.05] hover:bg-brand-50/40 dark:border-white/[0.05] dark:hover:bg-white/[0.03]">
                          {rk.map((k, i) => {
                            const same = !state.subtotals && prev && prev.kind === 'row' && rk.slice(0, i + 1).every((x, j) => x === prev.key[j]);
                            const hideFirst = state.subtotals && rowDims.length > 1 && i === 0;
                            return (
                              <td key={i} className={`max-w-[240px] truncate whitespace-nowrap px-3 py-1.5 text-xs ${k === BLANK ? 'italic text-ink2' : 'text-ink dark:text-[#e5e5e5]'}`} title={keyLabel(rowDims[i], k)}>
                                {same || hideFirst ? '' : keyLabel(rowDims[i], k)}
                              </td>
                            );
                          })}
                          {colDim &&
                            colKeys.map((ck) => {
                              const v = pv.cell(rk, ck);
                              return (
                                <td key={ck} className={tdNum} style={{ background: heatBg(ratio(v, rt, pv.grand(ck))) }}>
                                  {v === null ? '' : show(v, rt, pv.grand(ck))}
                                </td>
                              );
                            })}
                          <td className={`${tdNum} font-medium`} style={{ background: colDim ? undefined : heatBg(ratio(rt, rt, grand)) }}>
                            {show(rt, rt, grand)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="sticky bottom-0 bg-[#eef0f3] dark:bg-[#262626]">
                    <tr className="border-t-2 border-black/15 font-semibold dark:border-white/20">
                      <td colSpan={Math.max(1, rowDims.length)} className="px-3 py-2 text-xs text-ink dark:text-white">
                        Grand total
                      </td>
                      {colDim && colKeys.map((ck) => <td key={ck} className={tdNum}>{show(pv.grand(ck), grand, pv.grand(ck))}</td>)}
                      <td className={tdNum}>{show(grand, grand, grand)}</td>
                    </tr>
                  </tfoot>
                </table>
                {display.length > MAX_PREVIEW_ROWS && (
                  <p className="px-4 py-2 text-xs text-ink2">
                    {preview ? `Preview shows ${MAX_PREVIEW_ROWS} of ${display.length.toLocaleString('en-IN')} pivot rows — the download has all of them.` : `Showing ${MAX_PREVIEW_ROWS} of ${display.length.toLocaleString('en-IN')} rows. Filter to narrow down.`}
                  </p>
                )}
              </div>
            )}
          </Card>

          {chart1 && firstDim && (
            <div className={`grid gap-4 ${chart2 ? 'xl:grid-cols-2' : ''}`}>
              <Card title={`${title} by ${firstDim.label}`} subtitle={firstDim.ordered ? undefined : `Click a bar to filter${firstOther ? ` · top ${byFirst.length} shown, ${firstOther.label.replace('Other', 'other')}: ${fmtC(firstOther.value)}` : ''}`}>
                <Chart
                  id="pivot-c1"
                  option={chart1}
                  height={Math.max(260, firstDim.ordered ? 300 : byFirst.length * 26 + 40)}
                  ariaLabel={`Bar chart of ${title} by ${firstDim.label}`}
                  onClick={firstDim.ordered ? undefined : (p) => {
                    const b = byFirst[p.dataIndex];
                    if (b && !b.other) set({ filters: toggleFilter(state.filters, firstDim.id, b.key), filterDims: state.filterDims.includes(firstDim.id) ? state.filterDims : [...state.filterDims, firstDim.id] });
                  }}
                />
              </Card>
              {chart2 && colDim && (
                <Card title={`${title} by ${firstDim.label} and ${colDim.label}`} subtitle={agg === 'sum' || agg === 'count' ? 'Stacked' : 'Side by side'}>
                  <Chart id="pivot-c2" option={chart2} height={Math.max(300, firstDim.ordered ? 320 : Math.min(12, byFirst.length) * 30 + 60)} ariaLabel={`Stacked bar chart of ${title} by ${firstDim.label} and ${colDim.label}`} />
                </Card>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

