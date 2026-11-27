import { dateExtent, getDim, keyFn, keyLabel, listDims, listMeasures } from './engine';
import type { Agg, DashboardType, Dataset, DateBucket, MeasureId } from './types';
import type { ThemeName } from './theme';
import type { AllStates, CommonState, PivotState, PremiumState, SlicerState } from '../dashboards/state';

export interface AssistantContext {
  dashboardType: DashboardType;
  columns: { index: number; name: string; type: string }[];
  dimensions: { id: string; label: string }[];
  measures: { id: string; label: string }[];
  settings: Record<string, unknown>;
}

export interface AssistantTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantChanges {
  dashboardType?: DashboardType;
  title?: string;
  measureId?: string;
  aggregation?: Agg;
  timeGrain?: DateBucket;
  theme?: ThemeName;
  filterDimensions?: string[];
  filters?: { dimensionId: string; values: string[] }[];
  clearFilters?: boolean;
  dateRangePreset?: 'all' | 'last30days' | 'last90days' | 'last12months';
  pivot?: {
    rows?: string[];
    col?: string;
    showAs?: 'value' | 'row' | 'col' | 'total';
    sortBy?: 'label' | 'value';
    heat?: boolean;
    subtotals?: boolean;
  };
  slicer?: { charts?: string[]; bucket?: DateBucket };
  premium?: {
    tab?: 'overview' | 'breakdown' | 'explore';
    hierarchy?: string[];
    bucket?: DateBucket;
    heatX?: string;
    heatY?: string;
    scatterDim?: string;
    paretoDim?: string;
    measure2?: string;
    topN?: 5 | 10 | 15 | 20;
  };
}

export interface AssistantPlan {
  reply: string;
  changes: AssistantChanges;
}

const DASHBOARD_TYPES = ['pivot', 'slicer', 'premium'] as const;
const AGGREGATIONS = ['sum', 'count', 'avg', 'min', 'max', 'distinct'] as const;
const DATE_BUCKETS = ['year', 'quarter', 'month', 'week', 'day', 'weekday', 'monthname'] as const;
const THEMES = ['light', 'dark'] as const;
const RANGE_PRESETS = ['all', 'last30days', 'last90days', 'last12months'] as const;
const PIVOT_VIEWS = ['value', 'row', 'col', 'total'] as const;
const SORT_ORDERS = ['label', 'value'] as const;
const PREMIUM_TABS = ['overview', 'breakdown', 'explore'] as const;
const TOP_N = [5, 10, 15, 20] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOneOf<T extends readonly (string | number)[]>(value: unknown, values: T): value is T[number] {
  return values.some((candidate) => candidate === value);
}

function boundedString(value: unknown, max = 120): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

function stringList(value: unknown, maxItems: number, maxLength = 100): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.slice(0, maxItems).filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, maxLength));
}

function readDimensionSettings(value: unknown, maxItems: number): string[] | undefined {
  return stringList(value, maxItems, 80);
}

export function parseAssistantPlan(value: unknown): AssistantPlan | null {
  if (!isRecord(value) || typeof value.reply !== 'string' || !isRecord(value.changes)) return null;
  const raw = value.changes;
  const changes: AssistantChanges = {};

  if (isOneOf(raw.dashboardType, DASHBOARD_TYPES)) changes.dashboardType = raw.dashboardType;
  const title = boundedString(raw.title, 100);
  if (title) changes.title = title;
  const measureId = boundedString(raw.measureId, 80);
  if (measureId) changes.measureId = measureId;
  if (isOneOf(raw.aggregation, AGGREGATIONS)) changes.aggregation = raw.aggregation;
  if (isOneOf(raw.timeGrain, DATE_BUCKETS)) changes.timeGrain = raw.timeGrain;
  if (isOneOf(raw.theme, THEMES)) changes.theme = raw.theme;
  if (typeof raw.clearFilters === 'boolean') changes.clearFilters = raw.clearFilters;
  if (isOneOf(raw.dateRangePreset, RANGE_PRESETS)) changes.dateRangePreset = raw.dateRangePreset;

  const filterDimensions = readDimensionSettings(raw.filterDimensions, 20);
  if (filterDimensions) changes.filterDimensions = filterDimensions;
  if (Array.isArray(raw.filters)) {
    changes.filters = raw.filters.slice(0, 10).flatMap((filter) => {
      if (!isRecord(filter)) return [];
      const dimensionId = boundedString(filter.dimensionId, 80);
      const values = stringList(filter.values, 20, 120);
      return dimensionId && values ? [{ dimensionId, values }] : [];
    });
  }

  if (isRecord(raw.pivot)) {
    const pivot: NonNullable<AssistantChanges['pivot']> = {};
    const rows = readDimensionSettings(raw.pivot.rows, 3);
    if (rows) pivot.rows = rows;
    if (typeof raw.pivot.col === 'string') pivot.col = raw.pivot.col.slice(0, 80);
    if (isOneOf(raw.pivot.showAs, PIVOT_VIEWS)) pivot.showAs = raw.pivot.showAs;
    if (isOneOf(raw.pivot.sortBy, SORT_ORDERS)) pivot.sortBy = raw.pivot.sortBy;
    if (typeof raw.pivot.heat === 'boolean') pivot.heat = raw.pivot.heat;
    if (typeof raw.pivot.subtotals === 'boolean') pivot.subtotals = raw.pivot.subtotals;
    changes.pivot = pivot;
  }

  if (isRecord(raw.slicer)) {
    const slicer: NonNullable<AssistantChanges['slicer']> = {};
    const charts = readDimensionSettings(raw.slicer.charts, 3);
    if (charts) slicer.charts = charts;
    if (isOneOf(raw.slicer.bucket, DATE_BUCKETS)) slicer.bucket = raw.slicer.bucket;
    changes.slicer = slicer;
  }

  if (isRecord(raw.premium)) {
    const premium: NonNullable<AssistantChanges['premium']> = {};
    if (isOneOf(raw.premium.tab, PREMIUM_TABS)) premium.tab = raw.premium.tab;
    const hierarchy = readDimensionSettings(raw.premium.hierarchy, 3);
    if (hierarchy) premium.hierarchy = hierarchy;
    if (isOneOf(raw.premium.bucket, DATE_BUCKETS)) premium.bucket = raw.premium.bucket;
    for (const key of ['heatX', 'heatY', 'scatterDim', 'paretoDim'] as const) {
      if (typeof raw.premium[key] === 'string') premium[key] = raw.premium[key].slice(0, 80);
    }
    const measure2 = boundedString(raw.premium.measure2, 80);
    if (measure2) premium.measure2 = measure2;
    if (isOneOf(raw.premium.topN, TOP_N)) premium.topN = raw.premium.topN;
    changes.premium = premium;
  }

  return { reply: value.reply.trim().slice(0, 700), changes };
}

function commonSettings(state: CommonState) {
  return {
    measureId: state.measure,
    aggregation: state.agg,
    filterDimensions: state.filterDims,
    activeFilterCount: Object.values(state.filters).filter((values) => values?.length).length,
    dateRangeActive: Boolean(state.range && (state.range.from !== null || state.range.to !== null)),
  };
}

export function buildAssistantContext(ds: Dataset, dashboardType: DashboardType, states: AllStates): AssistantContext {
  const common = commonSettings(states[dashboardType]);
  const settings: Record<string, unknown> = { ...common };
  if (dashboardType === 'pivot') {
    Object.assign(settings, {
      rows: states.pivot.rows,
      col: states.pivot.col,
      showAs: states.pivot.showAs,
      sortBy: states.pivot.sortBy,
      heat: states.pivot.heat,
      subtotals: states.pivot.subtotals,
    });
  } else if (dashboardType === 'slicer') {
    Object.assign(settings, { charts: states.slicer.charts, timeGrain: states.slicer.bucket });
  } else {
    Object.assign(settings, {
      tab: states.premium.tab,
      hierarchy: states.premium.hierarchy,
      timeGrain: states.premium.bucket,
      heatX: states.premium.heatX,
      heatY: states.premium.heatY,
      scatterDim: states.premium.scatterDim,
      paretoDim: states.premium.paretoDim,
      measure2: states.premium.measure2,
      topN: states.premium.topN,
    });
  }
  return {
    dashboardType,
    columns: ds.columns.slice(0, 80).map(({ index, name, type }) => ({ index, name: name.slice(0, 80), type })),
    dimensions: listDims(ds).slice(0, 180).map(({ id, label }) => ({ id, label: label.slice(0, 100) })),
    measures: listMeasures(ds).map(({ id, label }) => ({ id, label: label.slice(0, 100) })),
    settings,
  };
}

export interface AppliedAssistantPlan {
  dashboardType: DashboardType;
  states: AllStates;
  theme: ThemeName;
  errors: string[];
}

function validDimensions(ds: Dataset) {
  return new Set(listDims(ds).map((dimension) => dimension.id));
}

function validMeasures(ds: Dataset) {
  return new Set(listMeasures(ds).map((measure) => measure.id));
}

function normalizeDimensions(ids: string[] | undefined, valid: Set<string>, max: number, errors: string[], label: string): string[] | undefined {
  if (!ids) return undefined;
  const validIds = [...new Set(ids.filter((id) => valid.has(id)))].slice(0, max);
  if (validIds.length !== ids.length) errors.push(`Some requested ${label} were not available and were skipped.`);
  return validIds;
}

function commonPatch<S extends CommonState>(ds: Dataset, state: S, changes: AssistantChanges, errors: string[]): Partial<CommonState> {
  const dimensions = validDimensions(ds);
  const measures = validMeasures(ds);
  const patch: Partial<CommonState> = {};
  if (changes.title !== undefined) patch.title = changes.title;
  if (changes.measureId !== undefined) {
    if (measures.has(changes.measureId)) patch.measure = changes.measureId as MeasureId;
    else errors.push('The requested measure was not available.');
  }
  const measure = patch.measure ?? state.measure;
  if (measure === 'count') {
    patch.agg = 'count';
  } else if (changes.aggregation !== undefined) {
    patch.agg = changes.aggregation;
  }
  const filterDimensions = normalizeDimensions(changes.filterDimensions, dimensions, 20, errors, 'filter fields');
  if (filterDimensions) patch.filterDims = filterDimensions;

  if (changes.clearFilters) {
    patch.filters = {};
    if (state.range) patch.range = { ...state.range, from: null, to: null };
  }
  if (changes.filters) {
    const filters = { ...(patch.filters ?? state.filters) };
    const filterDims = new Set(patch.filterDims ?? state.filterDims);
    for (const filter of changes.filters) {
      const dim = dimensions.has(filter.dimensionId) ? getDim(ds, filter.dimensionId) : undefined;
      if (!dim) {
        errors.push('A requested filter field was not available.');
        continue;
      }
      const keys = new Set(ds.rows.map(keyFn(dim)));
      const selected: string[] = [];
      for (const value of filter.values) {
        const labelMatches = [...keys].filter((key) => keyLabel(dim, key).toLowerCase() === value.toLowerCase());
        const key = keys.has(value) ? value : labelMatches.length === 1 ? labelMatches[0] : undefined;
        if (key !== undefined) selected.push(key);
        else errors.push(`A requested value for "${dim.label}" was not found and was skipped.`);
      }
      filters[filter.dimensionId] = [...new Set(selected)];
      filterDims.add(filter.dimensionId);
    }
    patch.filters = filters;
    patch.filterDims = [...filterDims];
  }

  if (changes.dateRangePreset) {
    if (changes.dateRangePreset === 'all') {
      if (state.range) patch.range = { ...state.range, from: null, to: null };
    } else {
      const dateCol = state.range?.col ?? ds.columns.find((column) => column.type === 'date')?.index;
      const extent = dateCol === undefined ? null : dateExtent(ds, dateCol);
      if (dateCol === undefined || !extent) {
        errors.push('A date-range change needs a date column with usable dates.');
      } else {
        const days = changes.dateRangePreset === 'last30days' ? 30 : changes.dateRangePreset === 'last90days' ? 90 : 365;
        patch.range = { col: dateCol, from: extent[1] - (days - 1) * 86_400_000, to: extent[1] };
      }
    }
  }
  return patch;
}

function applyTimeGrainToPivot(state: PivotState, ds: Dataset, bucket: DateBucket, errors: string[]): Pick<PivotState, 'rows' | 'col'> {
  const dateColumn = (state.col && getDim(ds, state.col)?.bucket ? getDim(ds, state.col)?.col : undefined) ?? ds.columns.find((column) => column.type === 'date')?.index;
  if (dateColumn === undefined) {
    errors.push('There is no date column for a time-grain change.');
    return { rows: state.rows, col: state.col };
  }
  const rows = state.rows.map((id) => {
    const dim = getDim(ds, id);
    return dim?.bucket && dim.col === dateColumn ? `d:${dateColumn}:${bucket}` : id;
  });
  const colDim = state.col ? getDim(ds, state.col) : undefined;
  const col = colDim?.bucket && colDim.col === dateColumn ? `d:${dateColumn}:${bucket}` : `d:${dateColumn}:${bucket}`;
  return { rows, col: rows.includes(col) ? null : col };
}

export function applyAssistantPlan(
  ds: Dataset,
  currentType: DashboardType,
  states: AllStates,
  currentTheme: ThemeName,
  plan: AssistantPlan,
): AppliedAssistantPlan {
  const changes = plan.changes;
  const dashboardType = changes.dashboardType ?? currentType;
  const errors: string[] = [];
  const dimensions = validDimensions(ds);
  const measures = validMeasures(ds);
  let nextStates = states;
  const common = commonPatch(ds, states[dashboardType], changes, errors);

  if (dashboardType === 'pivot') {
    const current = states.pivot;
    const patch: Partial<PivotState> = { ...common };
    const rows = normalizeDimensions(changes.pivot?.rows, dimensions, 3, errors, 'pivot rows');
    if (rows) patch.rows = rows;
    if (changes.pivot?.col !== undefined) {
      const col = changes.pivot.col;
      if (!col) patch.col = null;
      else if (dimensions.has(col) && !((patch.rows ?? current.rows).includes(col))) patch.col = col;
      else errors.push('The requested pivot column was not available or duplicates a row field.');
    }
    if (changes.pivot?.showAs) patch.showAs = changes.pivot.showAs;
    if (changes.pivot?.sortBy) patch.sortBy = changes.pivot.sortBy;
    if (changes.pivot?.heat !== undefined) patch.heat = changes.pivot.heat;
    if (changes.pivot?.subtotals !== undefined) patch.subtotals = changes.pivot.subtotals;
    if (changes.timeGrain) Object.assign(patch, applyTimeGrainToPivot({ ...current, ...patch }, ds, changes.timeGrain, errors));
    nextStates = { ...states, pivot: { ...current, ...patch } };
  } else if (dashboardType === 'slicer') {
    const current = states.slicer;
    const patch: Partial<SlicerState> = { ...common };
    const charts = normalizeDimensions(changes.slicer?.charts, dimensions, 3, errors, 'chart fields');
    if (charts) patch.charts = charts;
    if (changes.slicer?.bucket) patch.bucket = changes.slicer.bucket;
    if (changes.timeGrain) patch.bucket = changes.timeGrain;
    nextStates = { ...states, slicer: { ...current, ...patch } };
  } else {
    const current = states.premium;
    const patch: Partial<PremiumState> = { ...common };
    const hierarchy = normalizeDimensions(changes.premium?.hierarchy, dimensions, 3, errors, 'drill fields');
    if (hierarchy) patch.hierarchy = hierarchy;
    if (changes.premium?.tab) patch.tab = changes.premium.tab;
    if (changes.premium?.bucket) patch.bucket = changes.premium.bucket;
    if (changes.timeGrain) patch.bucket = changes.timeGrain;
    for (const key of ['heatX', 'heatY', 'scatterDim', 'paretoDim'] as const) {
      const id = changes.premium?.[key];
      if (id !== undefined) {
        if (!id) patch[key] = null;
        else if (dimensions.has(id)) patch[key] = id;
        else errors.push(`The requested ${key} field was not available.`);
      }
    }
    if (changes.premium?.measure2 !== undefined) {
      if (measures.has(changes.premium.measure2)) patch.measure2 = changes.premium.measure2;
      else errors.push('The requested second measure was not available.');
    }
    if (changes.premium?.topN !== undefined) patch.topN = changes.premium.topN;
    nextStates = { ...states, premium: { ...current, ...patch } };
  }

  return { dashboardType, states: nextStates, theme: changes.theme ?? currentTheme, errors };
}
