import type { EChartsCoreOption } from 'echarts/core';
import type { Tokens } from './theme';

type Fmt = (v: number | null) => string;

function tooltipBase(t: Tokens) {
  return {
    backgroundColor: t.surface,
    borderColor: t.border,
    borderWidth: 1,
    textStyle: { color: t.text, fontSize: 12 },
    extraCssText: 'box-shadow:0 4px 16px rgba(0,0,0,.12);border-radius:8px;',
    confine: true,
  };
}

function axisCommon(t: Tokens) {
  return {
    axisLine: { lineStyle: { color: t.axis } },
    axisTick: { show: false },
    axisLabel: { color: t.text2, fontSize: 11 },
    splitLine: { lineStyle: { color: t.grid, type: 'solid' as const, width: 1 } },
  };
}

function truncate(s: string, n = 18) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export interface BarItem {
  key: string;
  label: string;
  value: number | null;
  color?: string;
}

/** Single-series bar. Selected keys stay saturated; the rest go muted when something is selected. */
export function barOption(p: {
  items: BarItem[];
  t: Tokens;
  fmt: Fmt;
  horizontal?: boolean;
  selected?: string[];
  color?: string;
  name: string;
}): EChartsCoreOption {
  const { items, t, fmt, horizontal, selected = [] } = p;
  const sel = new Set(selected);
  const base = p.color ?? t.series[0];
  const data = items.map((it) => ({
    value: it.value,
    key: it.key,
    itemStyle: {
      color: sel.size && !sel.has(it.key) ? t.muted : (it.color ?? base),
      borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
    },
  }));
  const cats = items.map((it) => it.label);
  const catAxis = { type: 'category' as const, data: cats, ...axisCommon(t), splitLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: string) => truncate(v, horizontal ? 20 : 12), interval: horizontal ? 0 : 'auto' as const, hideOverlap: true } };
  const valAxis = { type: 'value' as const, ...axisCommon(t), axisLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: number) => fmt(v) } };
  return {
    grid: { left: 8, right: horizontal ? 64 : 12, top: 12, bottom: 8, containLabel: true },
    tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: t.grid, opacity: 0.5 } }, valueFormatter: (v: number) => fmt(v) },
    xAxis: horizontal ? valAxis : catAxis,
    yAxis: horizontal ? { ...catAxis, inverse: true } : valAxis,
    series: [
      {
        type: 'bar',
        name: p.name,
        data,
        barMaxWidth: 26,
        barCategoryGap: '30%',
        label: horizontal ? { show: items.length <= 15, position: 'right', color: t.text2, fontSize: 11, formatter: (x: { value: number }) => fmt(x.value) } : { show: false },
        emphasis: { focus: 'none', itemStyle: { opacity: 0.85 } },
        cursor: 'pointer',
      },
    ],
  };
}

export interface SeriesSpec {
  name: string;
  data: (number | null)[];
  color: string;
}

export function stackedOption(p: { categories: string[]; series: SeriesSpec[]; t: Tokens; fmt: Fmt; horizontal?: boolean; stack?: boolean }): EChartsCoreOption {
  const { t, fmt, horizontal } = p;
  const catAxis = { type: 'category' as const, data: p.categories, ...axisCommon(t), splitLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: string) => truncate(v, horizontal ? 20 : 12), hideOverlap: true } };
  const valAxis = { type: 'value' as const, ...axisCommon(t), axisLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: number) => fmt(v) } };
  const stack = p.stack ?? true;
  return {
    legend: { type: 'scroll', top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: t.text2, fontSize: 11 } },
    grid: { left: 8, right: 16, top: 34, bottom: 8, containLabel: true },
    tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: t.grid, opacity: 0.5 } }, valueFormatter: (v: number) => fmt(v) },
    xAxis: horizontal ? valAxis : catAxis,
    yAxis: horizontal ? { ...catAxis, inverse: true } : valAxis,
    series: p.series.map((s, i) => ({
      type: 'bar',
      name: s.name,
      stack: stack ? 'total' : undefined,
      data: s.data,
      barMaxWidth: 28,
      itemStyle: {
        color: s.color,
        borderColor: t.surface,
        borderWidth: stack ? 1 : 0,
        borderRadius: !stack ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : i === p.series.length - 1 ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0,
      },
      emphasis: { focus: 'series' },
    })),
  };
}

export function lineOption(p: {
  labels: string[];
  series: (SeriesSpec & { dashed?: boolean; area?: boolean; smooth?: boolean })[];
  t: Tokens;
  fmt: Fmt;
  zoom?: boolean;
}): EChartsCoreOption {
  const { t, fmt } = p;
  const legend = p.series.length > 1;
  return {
    legend: legend ? { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 3, textStyle: { color: t.text2, fontSize: 11 } } : undefined,
    grid: { left: 8, right: 16, top: legend ? 34 : 14, bottom: p.zoom ? 44 : 8, containLabel: true },
    tooltip: { ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: t.axis } }, valueFormatter: (v: number) => fmt(v) },
    xAxis: { type: 'category', data: p.labels, boundaryGap: false, ...axisCommon(t), splitLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, hideOverlap: true } },
    yAxis: { type: 'value', ...axisCommon(t), axisLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: number) => fmt(v) } },
    dataZoom: p.zoom
      ? [
          { type: 'inside', throttle: 50 },
          { type: 'slider', height: 18, bottom: 6, borderColor: t.grid, fillerColor: 'rgba(37,125,224,0.12)', handleStyle: { color: t.series[0] }, textStyle: { color: t.text2 }, dataBackground: { lineStyle: { color: t.axis }, areaStyle: { color: t.grid } } },
        ]
      : undefined,
    series: p.series.map((s) => ({
      type: 'line',
      name: s.name,
      data: s.data,
      smooth: s.smooth ?? false,
      showSymbol: p.labels.length <= 24,
      symbolSize: 7,
      connectNulls: true,
      lineStyle: { width: 2, color: s.color, type: s.dashed ? 'dashed' : 'solid' },
      itemStyle: { color: s.color, borderColor: t.surface, borderWidth: 2 },
      areaStyle: s.area ? { color: s.color, opacity: 0.08 } : undefined,
      emphasis: { focus: 'series' },
    })),
  };
}

export function heatmapOption(p: { x: string[]; y: string[]; data: [number, number, number | null][]; t: Tokens; fmt: Fmt; xName: string; yName: string }): EChartsCoreOption {
  const { t, fmt } = p;
  const vals = p.data.map((d) => d[2]).filter((v): v is number => v !== null);
  const min = vals.length ? Math.min(...vals) : 0;
  const max = vals.length ? Math.max(...vals) : 1;
  return {
    grid: { left: 8, right: 16, top: 8, bottom: 48, containLabel: true },
    tooltip: {
      ...tooltipBase(t),
      formatter: (q: { data: [number, number, number] }) => `${p.yName}: <b>${p.y[q.data[1]]}</b><br/>${p.xName}: <b>${p.x[q.data[0]]}</b><br/>${fmt(q.data[2])}`,
    },
    xAxis: { type: 'category', data: p.x, ...axisCommon(t), splitLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: string) => truncate(v, 10), hideOverlap: true } },
    yAxis: { type: 'category', data: p.y, inverse: true, ...axisCommon(t), splitLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: string) => truncate(v, 16) } },
    visualMap: {
      min,
      max: max === min ? min + 1 : max,
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 10,
      itemHeight: 140,
      text: [fmt(max), fmt(min)],
      textStyle: { color: t.text2, fontSize: 11 },
      inRange: { color: t.seq },
    },
    series: [{ type: 'heatmap', data: p.data, itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { borderColor: t.text, borderWidth: 1 } }, cursor: 'pointer' }],
  };
}

export interface TreeNode {
  name: string;
  key: string;
  value: number;
  children?: TreeNode[];
  itemStyle?: { color: string };
  label?: { color: string };
  upperLabel?: { color: string };
}

export function treemapOption(p: { nodes: TreeNode[]; t: Tokens; fmt: Fmt; name: string }): EChartsCoreOption {
  const { t, fmt } = p;
  return {
    tooltip: { ...tooltipBase(t), formatter: (q: { name: string; value: number; treePathInfo: { name: string }[] }) => `${q.treePathInfo.slice(1).map((x) => x.name).join(' › ')}<br/><b>${fmt(q.value)}</b>` },
    series: [
      {
        type: 'treemap',
        name: p.name,
        data: p.nodes,
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        width: '100%',
        height: '100%',
        top: 0,
        left: 0,
        label: { show: true, color: '#ffffff', fontSize: 11, overflow: 'truncate', formatter: (q: { name: string; value: number }) => `${q.name}\n${fmt(q.value)}` },
        upperLabel: { show: true, height: 20, color: '#ffffff', fontSize: 11, fontWeight: 600 },
        itemStyle: { borderColor: t.surface, borderWidth: 2, gapWidth: 2 },
        levels: [
          { itemStyle: { borderColor: t.surface, borderWidth: 0, gapWidth: 3 } },
          { itemStyle: { borderColor: t.surface, borderWidth: 2, gapWidth: 2 } },
        ],
        cursor: 'pointer',
      },
    ],
  };
}

export function scatterOption(p: { points: { name: string; x: number; y: number; size: number }[]; t: Tokens; fmtX: Fmt; fmtY: Fmt; xName: string; yName: string; label: string }): EChartsCoreOption {
  const { t } = p;
  const maxSize = Math.max(1, ...p.points.map((x) => x.size));
  return {
    grid: { left: 8, right: 24, top: 24, bottom: 28, containLabel: true },
    tooltip: { ...tooltipBase(t), formatter: (q: { data: { name: string; value: [number, number, number] } }) => `<b>${q.data.name}</b><br/>${p.xName}: ${p.fmtX(q.data.value[0])}<br/>${p.yName}: ${p.fmtY(q.data.value[1])}<br/>${p.label}: ${q.data.value[2].toLocaleString('en-IN')} rows` },
    xAxis: { type: 'value', name: p.xName, nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: t.text2, fontSize: 11 }, ...axisCommon(t), axisLabel: { color: t.text2, fontSize: 11, formatter: (v: number) => p.fmtX(v) } },
    yAxis: { type: 'value', name: p.yName, nameTextStyle: { color: t.text2, fontSize: 11, align: 'left' }, ...axisCommon(t), axisLine: { show: false }, axisLabel: { color: t.text2, fontSize: 11, formatter: (v: number) => p.fmtY(v) } },
    series: [
      {
        type: 'scatter',
        data: p.points.map((pt) => ({ name: pt.name, value: [pt.x, pt.y, pt.size] })),
        symbolSize: (v: [number, number, number]) => 8 + 22 * Math.sqrt(v[2] / maxSize),
        itemStyle: { color: t.series[0], opacity: 0.75, borderColor: t.surface, borderWidth: 2 },
        emphasis: { itemStyle: { opacity: 1 } },
        cursor: 'pointer',
      },
    ],
  };
}

/** Tiny line for KPI cards. */
export function sparkOption(values: (number | null)[], color: string): EChartsCoreOption {
  return {
    grid: { left: 0, right: 0, top: 2, bottom: 2 },
    xAxis: { type: 'category', show: false, boundaryGap: false, data: values.map((_, i) => i) },
    yAxis: { type: 'value', show: false, scale: true },
    tooltip: { show: false },
    series: [{ type: 'line', data: values, showSymbol: false, smooth: false, lineStyle: { width: 2, color }, areaStyle: { color, opacity: 0.08 }, silent: true }],
  };
}
