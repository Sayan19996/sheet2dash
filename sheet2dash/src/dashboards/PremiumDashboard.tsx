import { useEffect, useMemo, useState } from 'react';
import { BLANK, BUCKET_LABEL, applyFilters, DATE_BUCKETS, getDim, getMeasure, grouped, keyFn, keyLabel, listDims, listMeasures, measureTitle, measurer, total, groupAcc } from '../lib/engine';
import type { Bucket } from '../lib/engine';
import { excelNumFmt, fmtMeasure, fmtPct } from '../lib/format';
import { barOption, heatmapOption, lineOption, scatterOption, sparkOption, treemapOption } from '../lib/charts';
import type { TreeNode } from '../lib/charts';
import type { Dataset, DateBucket, Dim, Row } from '../lib/types';
import { Chart } from '../components/Chart';
import { Card, DataTable, Icon, Kpi, Segmented, Select } from '../components/ui';
import { useDash } from '../components/DashContext';
import type { PremiumState } from './state';
import { DashHeader, FilterBar, MeasurePicker, filtersText, rawTable, toggleFilter, useFiltered, useMeasure } from './shared';

type Overlay = 'none' | 'ma' | 'yoy';

function prevYearKey(key: string, b: DateBucket): string | null {
  const y = Number(key.slice(0, 4));
  if (!y) return null;
  if (b === 'month' || b === 'quarter') return `${y - 1}${key.slice(4)}`;
  if (b === 'year') return String(y - 1);
  if (b === 'day') return `${y - 1}${key.slice(4)}`;
  return null;
}

function movingAvg(vals: (number | null)[], n = 3): (number | null)[] {
  return vals.map((_, i) => {
    if (i < n - 1) return null;
    const w = vals.slice(i - n + 1, i + 1);
    if (w.some((v) => v === null)) return null;
    return (w as number[]).reduce((a, b) => a + b, 0) / n;
  });
}

function insights(p: { ds: Dataset; rows: Row[]; title: string; dim?: Dim; byDim: Bucket[]; trend: Bucket[]; bucket: DateBucket; additive: boolean; fmt: (v: number | null) => string; mzRows: ReturnType<typeof measurer>; dateCol: number | null }): string[] {
  const out: string[] = [];
  const { dim, byDim, trend, additive, fmt, title } = p;
  const real = byDim.filter((b) => !b.other && b.key !== BLANK);
  const sum = real.reduce((s, b) => s + (b.value ?? 0), 0) + byDim.filter((b) => b.other || b.key === BLANK).reduce((s, b) => s + (b.value ?? 0), 0);
  if (dim && real.length) {
    const top = real[0];
    out.push(additive && sum ? `${top.label} is the largest ${dim.label} with ${fmt(top.value)} — ${fmtPct((top.value ?? 0) / sum)} of the total.` : `${top.label} has the highest ${title} (${fmt(top.value)}).`);
  }
  if (dim && additive && sum > 0) {
    const all = grouped(p.rows, dim, p.mzRows).filter((b) => (b.value ?? 0) > 0);
    let acc = 0;
    let k = 0;
    for (const b of all) {
      acc += b.value ?? 0;
      k++;
      if (acc / sum >= 0.8) break;
    }
    if (all.length >= 5) out.push(`${k} of ${all.length} ${dim.label} values (${fmtPct(k / all.length, 0)}) make up 80% of ${title}.`);
  }
  const tr = trend.filter((b) => b.key !== BLANK && b.value !== null);
  if (tr.length >= 2) {
    const last = tr[tr.length - 1];
    const prev = tr[tr.length - 2];
    if (prev.value) {
      const ch = ((last.value ?? 0) - prev.value) / Math.abs(prev.value);
      out.push(`${title} ${ch >= 0 ? 'rose' : 'fell'} ${fmtPct(Math.abs(ch))} in ${last.label} compared with ${prev.label}.`);
    }
    const best = [...tr].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
    const worst = [...tr].sort((a, b) => (a.value ?? 0) - (b.value ?? 0))[0];
    if (tr.length >= 3) out.push(`Best ${BUCKET_LABEL[p.bucket].toLowerCase()}: ${best.label} (${fmt(best.value)}). Weakest: ${worst.label} (${fmt(worst.value)}).`);
  }
  if (dim && tr.length >= 2 && additive) {
    const lastKey = tr[tr.length - 1].key;
    const prevKey = tr[tr.length - 2].key;
    const dateCol = p.dateCol;
    if (dateCol !== null) {
      const tf = keyFn({ id: '', label: '', col: dateCol, bucket: p.bucket, ordered: true });
      const df = keyFn(dim);
      const cur = new Map<string, number>();
      const prv = new Map<string, number>();
      for (const r of p.rows) {
        const tk = tf(r);
        if (tk !== lastKey && tk !== prevKey) continue;
        const v = p.mzRows.countRows ? 1 : typeof p.mzRows.get(r) === 'number' ? (p.mzRows.get(r) as number) : 0;
        const m = tk === lastKey ? cur : prv;
        const dk = df(r);
        m.set(dk, (m.get(dk) ?? 0) + v);
      }
      let bestK: string | null = null;
      let bestG = 0;
      const floor = [...prv.values()].reduce((a, b) => a + b, 0) * 0.03;
      for (const [k, pv] of prv) {
        if (pv <= 0 || pv < floor || k === BLANK) continue;
        const g = ((cur.get(k) ?? 0) - pv) / pv;
        if (g > bestG) {
          bestG = g;
          bestK = k;
        }
      }
      if (bestK && bestG > 0.05) out.push(`Fastest growing ${dim.label}: ${keyLabel(dim, bestK)}, up ${fmtPct(bestG)} in the latest ${BUCKET_LABEL[p.bucket].toLowerCase()}.`);
    }
  }
  if (dim) {
    const blanks = byDim.find((b) => b.key === BLANK);
    if (blanks && blanks.rows / Math.max(1, p.rows.length) > 0.05) out.push(`${blanks.rows.toLocaleString('en-IN')} rows (${fmtPct(blanks.rows / p.rows.length)}) have no ${dim.label}. Worth cleaning up in the source file.`);
  }
  return out;
}

export function PremiumDashboard({ ds, state, set }: { ds: Dataset; state: PremiumState; set: (p: Partial<PremiumState>) => void }) {
  const { tokens: t, onModel, preview } = useDash();
  const [overlay, setOverlay] = useState<Overlay>('ma');
  const rows = useFiltered(ds, state);
  const { m, agg, title, fmt, fmtC } = useMeasure(ds, state);
  const mz = useMemo(() => measurer(m, agg), [m, agg]);
  const additive = agg === 'sum' || agg === 'count';
  const allDims = useMemo(() => listDims(ds), [ds]);
  const catDims = allDims.filter((d) => !d.bucket);
  const dateCol = state.range?.col ?? null;
  const hier = useMemo(() => state.hierarchy.map((id) => getDim(ds, id)).filter((d): d is Dim => !!d), [ds, state.hierarchy]);
  const mainDim = hier[0];

  /* ---------- overview */
  const timeDim: Dim | null = useMemo(() => (dateCol !== null ? { id: `d:${dateCol}:${state.bucket}`, label: BUCKET_LABEL[state.bucket], col: dateCol, bucket: state.bucket, ordered: true } : null), [dateCol, state.bucket]);
  const trend = useMemo(() => (timeDim ? grouped(rows, timeDim, mz).filter((b) => b.key !== BLANK) : []), [rows, timeDim?.id, mz]); // eslint-disable-line react-hooks/exhaustive-deps
  const trendRowsCount = useMemo(() => (timeDim ? grouped(rows, timeDim, measurer({ id: 'count', label: '', col: null }, 'count')).filter((b) => b.key !== BLANK) : []), [rows, timeDim?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalNow = useMemo(() => total(rows, mz), [rows, mz]);
  const totalAll = useMemo(() => total(ds.rows, mz), [ds, mz]);
  const last = trend[trend.length - 1];
  const prev = trend[trend.length - 2];
  const delta = last && prev && prev.value ? ((last.value ?? 0) - prev.value) / Math.abs(prev.value) : null;
  const lastRows = trendRowsCount[trendRowsCount.length - 1];
  const prevRows = trendRowsCount[trendRowsCount.length - 2];
  const rowsDelta = lastRows && prevRows && prevRows.value ? ((lastRows.value ?? 0) - prevRows.value) / prevRows.value : null;
  const bestPeriod = trend.length ? [...trend].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0] : null;
  const avgPerPeriod = trend.length && additive ? trend.reduce((s, b) => s + (b.value ?? 0), 0) / trend.length : null;

  const trendOpt = useMemo(() => {
    if (!timeDim || !trend.length) return null;
    const labels = trend.map((b) => b.label);
    const vals = trend.map((b) => b.value);
    const series: Parameters<typeof lineOption>[0]['series'] = [{ name: title, data: vals, color: t.series[0], area: true }];
    if (overlay === 'ma' && trend.length >= 4) series.push({ name: '3-period moving average', data: movingAvg(vals), color: t.series[1], dashed: true });
    if (overlay === 'yoy') {
      const all = grouped(rows, timeDim, mz);
      const map = new Map(all.map((b) => [b.key, b.value]));
      const py = trend.map((b) => {
        const k = prevYearKey(b.key, state.bucket);
        return k ? (map.get(k) ?? null) : null;
      });
      if (py.some((v) => v !== null)) series.push({ name: 'Same period last year', data: py, color: t.series[6], dashed: true });
    }
    return lineOption({ labels, series, t, fmt: fmtC, zoom: trend.length > 30 });
  }, [trend, overlay, t, fmtC, title, rows, mz, state.bucket, timeDim?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const byMain = useMemo(() => {
    if (!mainDim) return [];
    const base = state.filters[mainDim.id]?.length ? applyFilters(ds, state.filters, state.range, mainDim.id) : rows;
    return grouped(base, mainDim, mz, { top: state.topN + 1 });
  }, [rows, mainDim, mz, state.topN, ds, state.filters, state.range]);
  const topBars = useMemo(() => byMain.filter((b) => !b.other), [byMain]);
  const topOther = byMain.find((b) => b.other);
  const topOpt = useMemo(() => (mainDim ? barOption({ items: topBars.map((b) => ({ key: b.key, label: b.label, value: b.value })), t, fmt: fmtC, horizontal: !mainDim.ordered, name: title, selected: state.filters[mainDim.id] }) : null), [topBars, mainDim, t, fmtC, title, state.filters]);

  const notes = useMemo(() => insights({ ds, rows, title, dim: mainDim, byDim: byMain, trend, bucket: state.bucket, additive, fmt, mzRows: mz, dateCol }), [ds, rows, title, mainDim, byMain, trend, state.bucket, additive, fmt, mz, dateCol]);

  /* ---------- breakdown */
  const level = Math.min(state.drill.length, Math.max(0, hier.length - 1));
  const drillDim = hier[level];
  const drillRows = useMemo(() => {
    if (!state.drill.length) return rows;
    const fns = hier.slice(0, level).map(keyFn);
    return rows.filter((r) => fns.every((f, i) => f(r) === state.drill[i]));
  }, [rows, hier, state.drill, level]);
  const drillAll = useMemo(() => (drillDim ? grouped(drillRows, drillDim, mz, { top: 20 }) : []), [drillRows, drillDim, mz]);
  const drillBuckets = useMemo(() => drillAll.filter((b) => !b.other), [drillAll]);
  const drillOther = drillAll.find((b) => b.other);
  const drillOpt = useMemo(() => (drillDim ? barOption({ items: drillBuckets.map((b) => ({ key: b.key, label: b.label, value: b.value, color: t.series[level % t.series.length] })), t, fmt: fmtC, horizontal: !drillDim.ordered, name: title }) : null), [drillBuckets, drillDim, t, fmtC, title, level]);

  const treeOpt = useMemo(() => {
    if (!additive || !hier[0]) return null;
    const parent = hier[0];
    const child = hier[1];
    const parents = grouped(rows, parent, mz, { top: 8 });
    const pf = keyFn(parent);
    const nodes: TreeNode[] = parents.map((pb, i) => {
      const color = pb.other ? t.muted : t.series[i];
      // White labels everywhere except on the light slots, where dark ink stays readable.
      const ink = pb.other || (t.name === 'light' && i >= 2 && i <= 4) ? '#0b0b0b' : '#ffffff';
      const label = { color: ink };
      const upperLabel = { color: t.text }; // group header sits on the card surface
      if (!child || pb.other) return { name: pb.label, key: pb.key, value: Math.max(0, pb.value ?? 0), itemStyle: { color }, label };
      const sub = rows.filter((r) => pf(r) === pb.key);
      const kids = grouped(sub, child, mz, { top: 10 }).map((cb) => ({ name: cb.label, key: cb.key, value: Math.max(0, cb.value ?? 0), itemStyle: { color }, label }));
      return { name: pb.label, key: pb.key, value: Math.max(0, pb.value ?? 0), itemStyle: { color }, label, upperLabel, children: kids };
    });
    return { nodes, opt: treemapOption({ nodes, t, fmt: fmtC, name: title }) };
  }, [rows, hier, mz, t, fmtC, title, additive]);

  const paretoDim = useMemo(() => (state.paretoDim ? getDim(ds, state.paretoDim) : undefined) ?? mainDim, [ds, state.paretoDim, mainDim]);
  const pareto = useMemo(() => {
    if (!paretoDim || !additive) return null;
    const list = grouped(rows, paretoDim, mz).filter((b) => (b.value ?? 0) > 0 && b.key !== BLANK);
    const sum = list.reduce((s, b) => s + (b.value ?? 0), 0);
    if (!sum || list.length < 3) return null;
    let acc = 0;
    let cut = 0;
    const items = list.slice(0, 40).map((b, i) => {
      const before = acc;
      acc += b.value ?? 0;
      if (before / sum < 0.8) cut = i + 1;
      return { key: b.key, label: b.label, value: b.value, color: before / sum < 0.8 ? t.series[0] : t.muted, cum: acc / sum };
    });
    const opt = barOption({ items, t, fmt: fmtC, name: title });
    (opt as { tooltip: { formatter?: unknown } }).tooltip.formatter = (ps: { dataIndex: number }[]) => {
      const it = items[ps[0].dataIndex];
      return `<b>${it.label}</b><br/>${fmt(it.value)}<br/>Cumulative: ${fmtPct(it.cum)}`;
    };
    return { opt, cut, n: list.length, shown: items.length, items };
  }, [rows, paretoDim, mz, t, fmtC, fmt, title, additive]);

  /* ---------- explore */
  const hx = useMemo(() => (state.heatX ? getDim(ds, state.heatX) : undefined), [ds, state.heatX]);
  const hy = useMemo(() => (state.heatY ? getDim(ds, state.heatY) : undefined), [ds, state.heatY]);
  const heat = useMemo(() => {
    if (!hx || !hy || hx.id === hy.id) return null;
    const xs = grouped(rows, hx, mz, { top: hx.ordered ? undefined : 15 }).filter((b) => !b.other).slice(0, 36);
    const ys = grouped(rows, hy, mz, { top: 15 }).filter((b) => !b.other);
    const xi = new Map(xs.map((b, i) => [b.key, i]));
    const yi = new Map(ys.map((b, i) => [b.key, i]));
    const fx = keyFn(hx);
    const fy = keyFn(hy);
    const accs = groupAcc(rows, (r) => `${fx(r)}\u0001${fy(r)}`, mz);
    const data: [number, number, number | null][] = [];
    for (const [k, a] of accs) {
      const [kx, ky] = k.split('\u0001');
      const x = xi.get(kx);
      const y = yi.get(ky);
      if (x !== undefined && y !== undefined) data.push([x, y, mz.val(a)]);
    }
    return { xs, ys, data, opt: heatmapOption({ x: xs.map((b) => b.label), y: ys.map((b) => b.label), data, t, fmt: fmtC, xName: hx.label, yName: hy.label }) };
  }, [rows, hx, hy, mz, t, fmtC]);

  const m2 = useMemo(() => getMeasure(ds, state.measure2), [ds, state.measure2]);
  const agg2 = m2.col === null ? 'count' : 'sum';
  const sd = useMemo(() => (state.scatterDim ? getDim(ds, state.scatterDim) : undefined), [ds, state.scatterDim]);
  const scatter = useMemo(() => {
    if (!sd) return null;
    const mz2 = measurer(m2, agg2);
    const f = keyFn(sd);
    const a1 = groupAcc(rows, f, mz);
    const a2 = groupAcc(rows, f, mz2);
    const pts = [...a1.entries()]
      .filter(([k]) => k !== BLANK)
      .map(([k, a]) => ({ name: keyLabel(sd, k), x: mz.val(a) ?? 0, y: mz2.val(a2.get(k)!) ?? 0, size: a.rows }))
      .sort((a, b) => b.size - a.size)
      .slice(0, 300);
    return { pts, opt: scatterOption({ points: pts, t, fmtX: fmtC, fmtY: (v) => fmtMeasure(v, m2, agg2, { compact: true }), xName: title, yName: measureTitle(m2, agg2), label: 'Size' }) };
  }, [rows, sd, mz, m2, agg2, t, fmtC, title]);

  const cols = useMemo(() => rawTable(ds), [ds]);

  const sparkVals = trend.slice(-24).map((b) => b.value);
  const periodWord = BUCKET_LABEL[state.bucket].toLowerCase();

  useEffect(() => {
    const nf = excelNumFmt(m, agg);
    onModel({
      title: state.title,
      subtitle: `Premium dashboard · ${title}`,
      filtersText: filtersText(ds, state),
      kpis: [
        { label: title, value: fmt(totalNow), raw: totalNow, note: delta !== null ? `${delta >= 0 ? '+' : ''}${fmtPct(delta)} vs previous ${periodWord}` : undefined },
        { label: 'Rows', value: rows.length.toLocaleString('en-IN'), raw: rows.length },
        ...(avgPerPeriod !== null ? [{ label: `Average per ${periodWord}`, value: fmt(avgPerPeriod), raw: avgPerPeriod }] : []),
        ...(bestPeriod ? [{ label: `Best ${periodWord}`, value: bestPeriod.label, raw: bestPeriod.value, note: fmt(bestPeriod.value) }] : []),
      ],
      tables: [
        { name: 'Insights', headers: ['Insight'], kinds: ['text'], rows: notes.map((n) => [n]) },
        ...(trend.length ? [{ name: 'Trend', headers: [BUCKET_LABEL[state.bucket], title], kinds: ['text', 'number'] as ('text' | 'number')[], rows: trend.map((b) => [b.label, b.value]), numFmt: nf }] : []),
        ...(mainDim ? [{ name: `Top ${mainDim.label}`.slice(0, 31), headers: [mainDim.label, title, 'Share'], kinds: ['text', 'number', 'percent'] as ('text' | 'number' | 'percent')[], rows: byMain.map((b) => [b.label, b.value, additive && totalNow ? (b.value ?? 0) / totalNow : null]), numFmt: nf }] : []),
        ...(heat && hx && hy ? [{ name: 'Heatmap', headers: [hy.label, ...heat.xs.map((x) => x.label)], kinds: ['text', ...heat.xs.map(() => 'number' as const)] as ('text' | 'number')[], rows: heat.ys.map((y, yi) => [y.label, ...heat.xs.map((_, xi) => heat.data.find((d) => d[0] === xi && d[1] === yi)?.[2] ?? null)]), numFmt: nf }] : []),
      ],
      charts: [
        ...(trendOpt ? [{ id: 'prem-trend', title: `${title} over time` }] : []),
        ...(topOpt ? [{ id: 'prem-top', title: `Top ${mainDim?.label}` }] : []),
        ...(state.tab === 'breakdown' ? [...(drillOpt ? [{ id: 'prem-drill', title: `${title} by ${drillDim?.label}` }] : []), ...(treeOpt ? [{ id: 'prem-tree', title: 'Composition' }] : []), ...(pareto ? [{ id: 'prem-pareto', title: 'Concentration (80/20)' }] : [])] : []),
        ...(state.tab === 'explore' ? [...(heat ? [{ id: 'prem-heat', title: `${hy?.label} × ${hx?.label}` }] : []), ...(scatter ? [{ id: 'prem-scatter', title: `${title} vs ${measureTitle(m2, agg2)}` }] : [])] : []),
      ],
      rows,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, state, trend, byMain, notes, heat, totalNow]);

  const crossFilter = (dim: Dim | undefined, key: string | undefined) => {
    if (!dim || !key || key === '__other__') return;
    set({ filters: toggleFilter(state.filters, dim.id, key), filterDims: state.filterDims.includes(dim.id) ? state.filterDims : [...state.filterDims, dim.id] });
  };

  const dimOpts = catDims.map((d) => ({ value: d.id, label: d.label }));
  const allDimOpts = allDims.map((d) => ({ value: d.id, label: d.label }));

  return (
    <div className="space-y-4">
      <DashHeader title={state.title} onTitle={(title) => set({ title })}>
        <MeasurePicker ds={ds} state={state} set={set} />
        {dateCol !== null && (
          <Select ariaLabel="Time grain" className="!h-8 !w-auto text-xs" value={state.bucket} onChange={(v) => set({ bucket: v as DateBucket })} options={DATE_BUCKETS.filter((b) => !['weekday', 'monthname'].includes(b)).map((b) => ({ value: b, label: `By ${BUCKET_LABEL[b].toLowerCase()}` }))} />
        )}
      </DashHeader>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <FilterBar ds={ds} state={state} set={set} />
        <Segmented value={state.tab} onChange={(tab) => set({ tab })} options={[{ value: 'overview', label: 'Overview' }, { value: 'breakdown', label: 'Breakdown' }, { value: 'explore', label: 'Explore' }]} />
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label={title} value={fmtC(totalNow)} delta={delta !== null && last ? { pct: delta, label: `${last.label} vs ${prev?.label}` } : null} note={delta === null && totalAll && rows.length !== ds.rows.length && additive ? `${fmtPct((totalNow ?? 0) / totalAll)} of all data` : undefined}>
          {sparkVals.length > 2 && <Chart id="spark-1" option={sparkOption(sparkVals, t.series[0])} height={36} ariaLabel="Trend sparkline" watermark={false} />}
        </Kpi>
        <Kpi label="Rows" value={rows.length.toLocaleString('en-IN')} delta={rowsDelta !== null && lastRows ? { pct: rowsDelta, label: `latest ${periodWord}` } : null} note={rowsDelta === null ? (rows.length !== ds.rows.length ? `of ${ds.rows.length.toLocaleString('en-IN')}` : 'all rows') : undefined}>
          {trendRowsCount.length > 2 && <Chart id="spark-2" option={sparkOption(trendRowsCount.slice(-24).map((b) => b.value), t.series[2])} height={36} ariaLabel="Rows sparkline" watermark={false} />}
        </Kpi>
        <Kpi label={avgPerPeriod !== null ? `Average per ${periodWord}` : 'Average per row'} value={avgPerPeriod !== null ? fmtC(avgPerPeriod) : fmtC(m.col !== null && rows.length ? total(rows, measurer(m, 'avg')) : null)} note={trend.length ? `${trend.length} ${periodWord}s` : undefined} />
        <Kpi label={bestPeriod ? `Best ${periodWord}` : `Top ${mainDim?.label ?? ''}`} value={bestPeriod ? bestPeriod.label : (byMain[0]?.label ?? '–')} note={bestPeriod ? fmtC(bestPeriod.value) : byMain[0] ? fmtC(byMain[0].value) : undefined} />
      </div>

      {state.tab === 'overview' && (
        <div className="grid gap-4 xl:grid-cols-3">
          {trendOpt && (
            <Card
              className="xl:col-span-2"
              title={`${title} over time`}
              subtitle={`By ${periodWord} · drag the slider or scroll to zoom`}
              actions={<Segmented value={overlay} onChange={setOverlay} options={[{ value: 'none', label: 'Plain' }, { value: 'ma', label: 'Moving avg' }, { value: 'yoy', label: 'vs last year' }]} />}
            >
              <Chart id="prem-trend" option={trendOpt} height={320} ariaLabel={`Line chart of ${title} over time`} />
            </Card>
          )}
          <Card title="Insights" subtitle="Written from your data" className={trendOpt ? '' : 'xl:col-span-3'}>
            <ul className="space-y-2.5">
              {notes.map((n) => (
                <li key={n} className="flex gap-2 text-sm leading-snug text-ink dark:text-[#e5e5e5]">
                  <Icon name="spark" className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
                  <span>{n}</span>
                </li>
              ))}
              {notes.length === 0 && <li className="text-sm text-ink2">Add a date column or a category column to get insights.</li>}
            </ul>
          </Card>
          {topOpt && mainDim && (
            <Card
              className="xl:col-span-3"
              title={topOther ? `Top ${topBars.length} ${mainDim.label}` : `${title} by ${mainDim.label}`}
              subtitle={`Click a bar to filter the whole dashboard${topOther ? ` · ${topOther.label.replace('Other', 'other')} values: ${fmtC(topOther.value)}` : ''}`}
              actions={
                <div className="flex items-center gap-1.5">
                  <Select ariaLabel="Top dimension" className="!h-7 !w-auto max-w-[160px] text-xs" value={mainDim.id} onChange={(v) => set({ hierarchy: [v, ...state.hierarchy.filter((h) => h !== v)].slice(0, 3), drill: [] })} options={dimOpts} />
                  <Select ariaLabel="How many" className="!h-7 !w-auto text-xs" value={String(state.topN)} onChange={(v) => set({ topN: Number(v) })} options={[5, 10, 15, 20].map((n) => ({ value: String(n), label: `Top ${n}` }))} />
                </div>
              }
            >
              <Chart id="prem-top" option={topOpt} height={Math.max(200, topBars.length * 26 + 30)} ariaLabel={`Bar chart of top ${mainDim.label}`} onClick={(p) => crossFilter(mainDim, topBars[p.dataIndex]?.key)} />
            </Card>
          )}
        </div>
      )}

      {state.tab === 'breakdown' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card
            className="xl:col-span-2"
            title="Drill-down"
            subtitle={`${level < hier.length - 1 ? 'Click a bar to drill into it' : 'Lowest level reached'}${drillOther ? ` · top 19 shown, ${drillOther.label.replace('Other', 'other')}: ${fmtC(drillOther.value)}` : ''}`}
            actions={
              <div className="flex flex-wrap items-center gap-1">
                {[0, 1, 2].map((i) => (
                  <Select
                    key={i}
                    ariaLabel={`Drill level ${i + 1}`}
                    className="!h-7 !w-auto max-w-[140px] text-xs"
                    value={state.hierarchy[i] ?? ''}
                    onChange={(v) => {
                      const h = [...state.hierarchy];
                      if (!v) h.splice(i);
                      else h[i] = v;
                      set({ hierarchy: h.filter((x, k) => x && h.indexOf(x) === k), drill: [] });
                    }}
                    options={[...(i > 0 ? [{ value: '', label: '(none)' }] : []), ...allDimOpts.filter((o) => o.value === state.hierarchy[i] || !state.hierarchy.includes(o.value))]}
                  />
                ))}
              </div>
            }
          >
            <nav className="mb-2 flex flex-wrap items-center gap-1 text-xs" aria-label="Drill path">
              <button type="button" className={`rounded px-1.5 py-0.5 ${state.drill.length ? 'text-brand-600 hover:underline' : 'font-semibold text-ink dark:text-white'}`} onClick={() => set({ drill: [] })}>
                All {hier[0]?.label}
              </button>
              {state.drill.map((k, i) => (
                <span key={i} className="flex items-center gap-1">
                  <Icon name="chevron" className="h-3 w-3 -rotate-90 text-ink2" />
                  <button type="button" className={`rounded px-1.5 py-0.5 ${i < state.drill.length - 1 ? 'text-brand-600 hover:underline' : 'font-semibold text-ink dark:text-white'}`} onClick={() => set({ drill: state.drill.slice(0, i + 1) })}>
                    {keyLabel(hier[i], k)}
                  </button>
                </span>
              ))}
            </nav>
            {drillOpt && drillDim && (
              <Chart
                id="prem-drill"
                option={drillOpt}
                height={drillDim.ordered ? 300 : Math.max(220, drillBuckets.length * 26 + 30)}
                ariaLabel={`Drill-down bar chart by ${drillDim.label}`}
                onClick={(p) => {
                  const b = drillBuckets[p.dataIndex];
                  if (!b || b.other || level >= hier.length - 1) return;
                  set({ drill: [...state.drill.slice(0, level), b.key] });
                }}
              />
            )}
          </Card>
          {treeOpt && (
            <Card title="Composition" subtitle={`${hier[0]?.label}${hier[1] ? ` › ${hier[1].label}` : ''} · click a block to filter`}>
              <Chart id="prem-tree" option={treeOpt.opt} height={360} ariaLabel="Treemap of composition" onClick={(p) => {
                const d = p.data as { key?: string } | undefined;
                const parent = treeOpt.nodes.find((n) => n.key === d?.key);
                if (parent) crossFilter(hier[0], parent.key);
                else if (hier[1] && d?.key) crossFilter(hier[1], d.key);
              }} />
            </Card>
          )}
          {pareto && paretoDim && (
            <Card
              title="Concentration (80/20)"
              subtitle={`${pareto.cut} of ${pareto.n} ${paretoDim.label} make 80% of ${title}${pareto.shown < pareto.n ? ` · top ${pareto.shown} shown` : ''}`}
              actions={<Select ariaLabel="80/20 field" className="!h-7 !w-auto max-w-[140px] text-xs" value={paretoDim.id} onChange={(v) => set({ paretoDim: v })} options={dimOpts} />}
            >
              <Chart id="prem-pareto" option={pareto.opt} height={360} ariaLabel="Pareto chart" onClick={(p) => crossFilter(paretoDim, pareto.items[p.dataIndex]?.key)} />
              <div className="mt-1 flex items-center gap-3 text-[11px] text-ink2">
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.series[0] }} />Top 80%</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.muted }} />Long tail</span>
              </div>
            </Card>
          )}
          {!additive && <p className="text-xs text-ink2 xl:col-span-2">Composition and 80/20 views need Sum or Count — averages and min/max don't add up.</p>}
        </div>
      )}

      {state.tab === 'explore' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card
            title="Heatmap"
            subtitle={hx && hy ? `${hy.label} × ${hx.label} · click a cell to filter` : 'Pick two fields'}
            actions={
              <div className="flex items-center gap-1">
                <Select ariaLabel="Heatmap rows" className="!h-7 !w-auto max-w-[130px] text-xs" value={state.heatY ?? ''} onChange={(v) => set({ heatY: v || null })} options={allDimOpts} />
                <span className="text-xs text-ink2">×</span>
                <Select ariaLabel="Heatmap columns" className="!h-7 !w-auto max-w-[130px] text-xs" value={state.heatX ?? ''} onChange={(v) => set({ heatX: v || null })} options={allDimOpts} />
              </div>
            }
          >
            {heat ? (
              <Chart id="prem-heat" option={heat.opt} height={Math.max(260, heat.ys.length * 28 + 90)} ariaLabel="Heatmap" onClick={(p) => {
                const d = p.data as [number, number, number];
                if (!hy || !hx) return;
                const ky = heat.ys[d[1]]?.key;
                const kx = heat.xs[d[0]]?.key;
                let f = state.filters;
                if (ky && !hy.ordered) f = toggleFilter(f, hy.id, ky);
                if (kx && !hx.ordered) f = toggleFilter(f, hx.id, kx);
                const add = [hy, hx].filter((d2) => !d2.ordered && !state.filterDims.includes(d2.id)).map((d2) => d2.id);
                set({ filters: f, filterDims: [...state.filterDims, ...add] });
              }} />
            ) : (
              <p className="py-10 text-center text-sm text-ink2">Choose two different fields.</p>
            )}
          </Card>
          <Card
            title="Relationship"
            subtitle={sd ? `Each dot is one ${sd.label} · size = rows` : 'Pick a field'}
            actions={
              <div className="flex items-center gap-1">
                <Select ariaLabel="Dots" className="!h-7 !w-auto max-w-[120px] text-xs" value={state.scatterDim ?? ''} onChange={(v) => set({ scatterDim: v || null })} options={dimOpts} />
                <span className="text-xs text-ink2">vs</span>
                <Select ariaLabel="Second measure" className="!h-7 !w-auto max-w-[140px] text-xs" value={state.measure2} onChange={(v) => set({ measure2: v })} options={listMeasures(ds).map((x) => ({ value: x.id, label: x.label }))} />
              </div>
            }
          >
            {scatter ? <Chart id="prem-scatter" option={scatter.opt} height={360} ariaLabel="Scatter chart" onClick={(p) => crossFilter(sd, scatter.pts[p.dataIndex] ? [...groupAcc(rows, keyFn(sd!), mz).keys()].find((k) => keyLabel(sd, k) === scatter.pts[p.dataIndex].name) : undefined)} /> : <p className="py-10 text-center text-sm text-ink2">Choose a field.</p>}
          </Card>
          <Card title="Rows in view" className="xl:col-span-2">
            <DataTable columns={cols} rows={rows} maxRows={preview ? 100 : undefined} />
          </Card>
        </div>
      )}
    </div>
  );
}
