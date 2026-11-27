import { autoBucket, dateExtent, listDims, pickDateCol, pickDims, pickMeasure } from '../lib/engine';
import type { Agg, Dataset, DateBucket, DateRange, DimId, Filters, MeasureId } from '../lib/types';

export interface CommonState {
  title: string;
  measure: MeasureId;
  agg: Agg;
  filters: Filters;
  /** Dimensions shown as filters / slicers, in order. */
  filterDims: DimId[];
  range: DateRange | null;
}

export interface PivotState extends CommonState {
  rows: DimId[];
  col: DimId | null;
  showAs: 'value' | 'row' | 'col' | 'total';
  sortBy: 'label' | 'value';
  heat: boolean;
  subtotals: boolean;
  collapsed: string[];
}

export interface SlicerState extends CommonState {
  charts: DimId[]; // up to 3 breakdown charts
  bucket: DateBucket;
}

export interface PremiumState extends CommonState {
  tab: 'overview' | 'breakdown' | 'explore';
  hierarchy: DimId[]; // drill path
  drill: string[]; // keys chosen along the hierarchy
  bucket: DateBucket;
  heatX: DimId | null;
  heatY: DimId | null;
  scatterDim: DimId | null;
  paretoDim: DimId | null;
  measure2: MeasureId;
  topN: number;
}

export interface AllStates {
  pivot: PivotState;
  slicer: SlicerState;
  premium: PremiumState;
}

function baseTitle(ds: Dataset) {
  const n = ds.fileName.replace(/\.[^.]+$/, '');
  return ds.sheetName && ds.sheetName !== n ? `${n} — ${ds.sheetName}` : n;
}

export function defaultStates(ds: Dataset): AllStates {
  const measure = pickMeasure(ds);
  const agg: Agg = measure === 'count' ? 'count' : 'sum';
  const dims = pickDims(ds, 5);
  const dateCol = pickDateCol(ds);
  const span = dateCol !== null ? dateExtent(ds, dateCol) : null;
  const bucket = autoBucket(span);
  const dateDims = dateCol !== null ? [`d:${dateCol}:${bucket}`] : [];
  const allDims = listDims(ds);
  const fallbackDim = dims[0] ?? dateDims[0] ?? allDims[0]?.id ?? null;
  // Most granular category (e.g. customer, dealer) for 80/20 and scatter views.
  const granular = [...pickDims(ds, 8)].sort((a, b) => ds.columns[Number(b.split(':')[1])].cardinality - ds.columns[Number(a.split(':')[1])].cardinality)[0] ?? null;
  const nums = ds.columns.filter((c) => c.type === 'number' && `m:${c.index}` !== measure);
  const range: DateRange | null = dateCol !== null ? { col: dateCol, from: null, to: null } : null;
  const common: CommonState = { title: baseTitle(ds), measure, agg, filters: {}, filterDims: dims.slice(0, 4), range };

  const pivotCol = dateCol !== null && span && (span[1] - span[0]) / 86400000 > 300 ? `d:${dateCol}:${(span[1] - span[0]) / 86400000 > 800 ? 'year' : 'quarter'}` : (dims[1] ?? null);
  return {
    pivot: {
      ...common,
      filterDims: dims.slice(1, 4),
      rows: fallbackDim ? [fallbackDim] : [],
      col: pivotCol && pivotCol !== fallbackDim ? pivotCol : null,
      showAs: 'value',
      sortBy: 'value',
      heat: true,
      subtotals: true,
      collapsed: [],
    },
    slicer: {
      ...common,
      charts: (dims.length ? dims : allDims.map((d) => d.id)).slice(0, 3),
      bucket,
    },
    premium: {
      ...common,
      tab: 'overview',
      hierarchy: dims.slice(0, 3).length ? dims.slice(0, 3) : fallbackDim ? [fallbackDim] : [],
      drill: [],
      bucket,
      heatX: dateCol !== null ? `d:${dateCol}:${bucket === 'day' || bucket === 'week' ? 'weekday' : 'monthname'}` : (dims[1] ?? null),
      heatY: dims[0] ?? null,
      scatterDim: granular,
      paretoDim: granular,
      measure2: nums.length ? `m:${nums[0].index}` : 'count',
      topN: 10,
    },
  };
}
