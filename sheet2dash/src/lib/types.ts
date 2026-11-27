export type ColType = 'number' | 'date' | 'string';

export interface Column {
  index: number;
  name: string;
  type: ColType;
  /** Currency symbol detected in the source cells (e.g. "₹", "$"). */
  currency?: string;
  /** Values looked like percentages ("12%"). Stored as fractions. */
  percent?: boolean;
  /** Number of distinct non-empty values (capped at 10 001). */
  cardinality: number;
  /** Count of empty cells. */
  empty: number;
}

/** A cell after parsing: numbers and dates are numbers (dates = epoch ms), text is string. */
export type Cell = number | string | null;
export type Row = Cell[];

export interface Dataset {
  fileName: string;
  sheetName: string;
  columns: Column[];
  rows: Row[];
}

export type Agg = 'sum' | 'count' | 'avg' | 'min' | 'max' | 'distinct';

export type DateBucket = 'year' | 'quarter' | 'month' | 'week' | 'day' | 'weekday' | 'monthname';

/** A field that can be grouped by. "c:3" = text column 3, "d:2:month" = date column 2 bucketed by month. */
export type DimId = string;
/** A measure: "m:4" = numeric column 4, "count" = number of rows. */
export type MeasureId = string;

export interface Dim {
  id: DimId;
  label: string;
  col: number;
  bucket?: DateBucket;
  /** True when keys have a natural order (dates). */
  ordered: boolean;
}

export interface Measure {
  id: MeasureId;
  label: string;
  col: number | null;
  currency?: string;
  percent?: boolean;
}

/** Active filters: dimension id -> selected keys. Empty/missing = no filter. */
export type Filters = Record<DimId, string[]>;

export interface DateRange {
  col: number;
  from: number | null;
  to: number | null;
}

export type DashboardType = 'pivot' | 'slicer' | 'premium';

/** What exporters (Excel / PDF) need from whichever dashboard is on screen. */
export interface ExportModel {
  title: string;
  subtitle: string;
  filtersText: string[];
  kpis: { label: string; value: string; raw: number | null; note?: string }[];
  tables: ExportTable[];
  /** Chart ids registered with the chart registry, in display order. */
  charts: { id: string; title: string }[];
  /** Raw rows after filters, for the Data sheet. */
  rows: Row[];
}

export interface ExportTable {
  name: string;
  headers: string[];
  /** Column kinds, so Excel gets proper number formats. */
  kinds: ('text' | 'number' | 'percent')[];
  rows: (string | number | null)[][];
  /** Row indexes that are subtotal / total rows (bolded). */
  totalRows?: number[];
  numFmt?: string;
}
