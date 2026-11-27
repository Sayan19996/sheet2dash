import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/* ------------------------------------------------------------------ icons */
const paths: Record<string, string> = {
  upload: 'M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  download: 'M12 4v12m0 0-4-4m4 4 4-4M4 18v0a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2',
  x: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12l5 5 9-11',
  chevron: 'M6 9l6 6 6-6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4',
  filter: 'M4 5h16l-6 8v5l-4 2v-7L4 5Z',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  sun: 'M12 4V2m0 20v-2m8-8h2M2 12h2m13.66-5.66 1.41-1.41M4.93 19.07l1.41-1.41m0-11.32L4.93 4.93m14.14 14.14-1.41-1.41M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  spark: 'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
  arrowUp: 'M12 19V5m0 0-6 6m6-6 6 6',
  arrowDown: 'M12 5v14m0 0-6-6m6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 6l-6 6 6 6',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3Z',
  info: 'M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
};

export function Icon({ name, className = 'h-4 w-4' }: { name: keyof typeof paths | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={paths[name] ?? ''} />
    </svg>
  );
}

/* ----------------------------------------------------------------- layout */
export function Card({ title, subtitle, actions, children, className = '', pad = true }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`rounded-xl border border-black/10 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-white/10 dark:bg-[#191919] ${className}`}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 px-4 pt-3.5">
          <div className="min-w-0">
            {title && <h3 className="truncate text-sm font-semibold text-ink dark:text-[#efefef]">{title}</h3>}
            {subtitle && <p className="mt-0.5 truncate text-xs text-ink2 dark:text-[#9c9c9c]">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'p-4 pt-2' : ''}>{children}</div>
    </section>
  );
}

export function Button({ children, onClick, variant = 'secondary', size = 'md', disabled, className = '', title, type = 'button' }: { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; disabled?: boolean; className?: string; title?: string; type?: 'button' | 'submit' }) {
  const v = {
    primary: 'bg-brand-700 text-white hover:bg-brand-600 disabled:bg-brand-200',
    secondary: 'border border-black/10 bg-white text-ink hover:bg-black/[0.03] dark:border-white/15 dark:bg-[#222] dark:text-[#efefef] dark:hover:bg-white/5',
    ghost: 'text-ink2 hover:bg-black/5 hover:text-ink dark:text-[#9c9c9c] dark:hover:bg-white/10 dark:hover:text-white',
    danger: 'text-[#c22a2b] hover:bg-red-50 dark:hover:bg-red-950',
  }[variant];
  const s = { sm: 'h-7 px-2 text-xs gap-1', md: 'h-9 px-3 text-sm gap-1.5', lg: 'h-11 px-5 text-base gap-2' }[size];
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick} className={`inline-flex items-center justify-center rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${v} ${s} ${className}`}>
      {children}
    </button>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-ink2 dark:text-[#9c9c9c]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink2/80 dark:text-[#9c9c9c]">{hint}</span>}
    </label>
  );
}

const selectCls =
  'h-9 w-full rounded-lg border border-black/10 bg-white px-2.5 text-sm text-ink outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 dark:border-white/15 dark:bg-[#222] dark:text-[#efefef] dark:focus:ring-brand-900';

export function Select<T extends string>({ value, onChange, options, className = '', ariaLabel }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string; ariaLabel?: string }) {
  return (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value as T)} className={`${selectCls} ${className}`}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-lg bg-black/[0.05] p-0.5 dark:bg-white/10" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${value === o.value ? 'bg-white text-ink shadow-sm dark:bg-[#333] dark:text-white' : 'text-ink2 hover:text-ink dark:text-[#9c9c9c] dark:hover:text-white'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------- multi-select pop */
export interface Option {
  key: string;
  label: string;
  count?: number;
}

function useOutside(ref: React.RefObject<HTMLElement | null>, onOut: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOut();
    };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onOut();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [ref, onOut, active]);
}

/** Checkbox list with search, select-all and "only". Used by slicers and filter dropdowns. */
export function CheckList({ options, selected, onChange, maxHeight = 240 }: { options: Option[]; selected: string[]; onChange: (keys: string[]) => void; maxHeight?: number }) {
  const [q, setQ] = useState('');
  const sel = useMemo(() => new Set(selected), [selected]);
  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const list = qq ? options.filter((o) => o.label.toLowerCase().includes(qq)) : options;
    return list.slice(0, 500);
  }, [options, q]);
  const toggle = (k: string) => {
    const next = new Set(sel);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    onChange([...next]);
  };
  return (
    <div>
      {options.length > 7 && (
        <div className="relative mb-1.5">
          <Icon name="search" className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-ink2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${options.length.toLocaleString('en-IN')} values`} className="h-7 w-full rounded-md border border-black/10 bg-white pl-7 pr-2 text-xs outline-none focus:border-brand-500 dark:border-white/15 dark:bg-[#222] dark:text-white" />
        </div>
      )}
      <div className="mb-1 flex items-center justify-between text-[11px] text-ink2 dark:text-[#9c9c9c]">
        <span>{sel.size ? `${sel.size} selected` : 'All'}</span>
        <span className="flex gap-2">
          {q && shown.length > 0 && (
            <button type="button" className="hover:text-brand-600" onClick={() => onChange([...new Set([...selected, ...shown.map((o) => o.key)])])}>
              Select shown
            </button>
          )}
          {sel.size > 0 && (
            <button type="button" className="hover:text-brand-600" onClick={() => onChange([])}>
              Clear
            </button>
          )}
        </span>
      </div>
      <ul className="scroll-thin space-y-px overflow-y-auto pr-1" style={{ maxHeight }}>
        {shown.map((o) => {
          const on = sel.has(o.key);
          const zero = o.count === 0;
          return (
            <li key={o.key} className="group flex items-center">
              <button type="button" onClick={() => toggle(o.key)} className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs hover:bg-black/[0.04] dark:hover:bg-white/5 ${zero && !on ? 'opacity-45' : ''}`} aria-pressed={on}>
                <span className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${on ? 'border-brand-700 bg-brand-700 text-white' : 'border-black/25 dark:border-white/30'}`}>{on && <Icon name="check" className="h-2.5 w-2.5" />}</span>
                <span className="min-w-0 flex-1 truncate text-ink dark:text-[#efefef]" title={o.label}>
                  {o.label}
                </span>
                {o.count !== undefined && <span className="tnum shrink-0 text-[11px] text-ink2 dark:text-[#9c9c9c]">{o.count.toLocaleString('en-IN')}</span>}
              </button>
              <button type="button" onClick={() => onChange([o.key])} className="ml-0.5 hidden rounded px-1 text-[10px] font-medium text-brand-600 hover:bg-brand-50 group-hover:block dark:hover:bg-white/10" title="Select only this">
                only
              </button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="px-1.5 py-2 text-xs text-ink2">No matches</li>}
        {options.length > 500 && !q && <li className="px-1.5 py-1 text-[11px] text-ink2">Showing first 500 — search to find more</li>}
      </ul>
    </div>
  );
}

export function MultiSelect({ label, options, selected, onChange, onRemove }: { label: string; options: Option[]; selected: string[]; onChange: (keys: string[]) => void; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false), open);
  const summary = selected.length === 0 ? 'All' : selected.length === 1 ? (options.find((o) => o.key === selected[0])?.label ?? selected[0]) : `${selected.length} selected`;
  return (
    <div ref={ref} className="relative">
      <div className={`flex h-8 items-center rounded-lg border text-xs ${selected.length ? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-900/40' : 'border-black/10 bg-white dark:border-white/15 dark:bg-[#222]'}`}>
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex h-full items-center gap-1.5 pl-2.5 pr-2" aria-expanded={open}>
          <span className="text-ink2 dark:text-[#9c9c9c]">{label}:</span>
          <span className="max-w-[140px] truncate font-medium text-ink dark:text-white">{summary}</span>
          <Icon name="chevron" className="h-3.5 w-3.5 text-ink2" />
        </button>
        {onRemove && (
          <button type="button" onClick={onRemove} className="mr-1 rounded p-0.5 text-ink2 hover:bg-black/5 hover:text-ink dark:hover:bg-white/10" aria-label={`Remove ${label} filter`}>
            <Icon name="x" className="h-3 w-3" />
          </button>
        )}
      </div>
      {open && (
        <div className="absolute left-0 top-9 z-40 w-72 rounded-xl border border-black/10 bg-white p-2.5 shadow-xl dark:border-white/15 dark:bg-[#1f1f1f]">
          <CheckList options={options} selected={selected} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

/** Small popover with a list of choices (used for "+ Add filter"). */
export function AddMenu({ label, items, onPick }: { label: string; items: { id: string; label: string }[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false), open);
  if (!items.length) return null;
  return (
    <div ref={ref} className="relative">
      <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>
        <Icon name="plus" className="h-3.5 w-3.5" /> {label}
      </Button>
      {open && (
        <ul className="scroll-thin absolute left-0 top-8 z-40 max-h-72 w-64 overflow-y-auto rounded-xl border border-black/10 bg-white p-1 shadow-xl dark:border-white/15 dark:bg-[#1f1f1f]">
          {items.map((it) => (
            <li key={it.id}>
              <button type="button" onClick={() => (onPick(it.id), setOpen(false))} className="w-full truncate rounded-md px-2 py-1.5 text-left text-xs text-ink hover:bg-black/[0.04] dark:text-[#efefef] dark:hover:bg-white/5">
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- KPI tile */
export function Kpi({ label, value, note, delta, children }: { label: string; value: string; note?: ReactNode; delta?: { pct: number | null; goodWhenUp?: boolean; label: string } | null; children?: ReactNode }) {
  let deltaEl: ReactNode = null;
  if (delta && delta.pct !== null && Number.isFinite(delta.pct)) {
    const up = delta.pct >= 0;
    const good = delta.goodWhenUp === false ? !up : up;
    deltaEl = (
      <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${good ? 'text-[#006c10] dark:text-[#53c556]' : 'text-[#c22a2b] dark:text-[#eb6263]'}`}>
        <Icon name={up ? 'arrowUp' : 'arrowDown'} className="h-3 w-3" />
        {Math.abs(delta.pct * 100).toFixed(1)}%<span className="ml-1 font-normal text-ink2 dark:text-[#9c9c9c]">{delta.label}</span>
      </span>
    );
  }
  return (
    <div className="rounded-xl border border-black/10 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#191919]">
      <div className="truncate text-xs font-medium text-ink2 dark:text-[#9c9c9c]" title={label}>
        {label}
      </div>
      <div className="mt-1 truncate text-2xl font-semibold tracking-tight text-ink dark:text-[#efefef]" title={value}>
        {value}
      </div>
      <div className="mt-0.5 flex min-h-4 flex-wrap items-center gap-x-2 text-xs text-ink2 dark:text-[#9c9c9c]">
        {deltaEl}
        {note && <span className="truncate">{note}</span>}
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------- data table */
export interface TableCol {
  key: string;
  label: string;
  align?: 'left' | 'right';
  render?: (v: unknown) => string;
}

export function DataTable({ columns, rows, pageSize = 25, maxRows, searchable = true, emptyText = 'No rows match the current filters.' }: { columns: TableCol[]; rows: unknown[][]; pageSize?: number; maxRows?: number; searchable?: boolean; emptyText?: string }) {
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    let list = rows;
    if (qq) list = rows.filter((r) => r.some((v) => v !== null && String(v).toLowerCase().includes(qq)));
    if (sort) {
      const { i, dir } = sort;
      list = [...list].sort((a, b) => {
        const x = a[i];
        const y = b[i];
        if (x === y) return 0;
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
      });
    }
    return list;
  }, [rows, q, sort]);
  const capped = maxRows !== undefined ? filtered.slice(0, maxRows) : filtered;
  const pages = Math.max(1, Math.ceil(capped.length / pageSize));
  const p = Math.min(page, pages - 1);
  const view = capped.slice(p * pageSize, (p + 1) * pageSize);
  useEffect(() => setPage(0), [rows, q]);
  return (
    <div>
      {searchable && (
        <div className="mb-2 flex items-center justify-between gap-3">
          <div className="relative w-64 max-w-full">
            <Icon name="search" className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search rows" className="h-8 w-full rounded-lg border border-black/10 bg-white pl-8 pr-2 text-xs outline-none focus:border-brand-500 dark:border-white/15 dark:bg-[#222] dark:text-white" />
          </div>
          <span className="tnum text-xs text-ink2 dark:text-[#9c9c9c]">{filtered.length.toLocaleString('en-IN')} rows</span>
        </div>
      )}
      <div className="scroll-thin overflow-x-auto rounded-lg border border-black/10 dark:border-white/10">
        <table className="w-full border-collapse text-xs">
          <thead className="bg-black/[0.03] dark:bg-white/5">
            <tr>
              {columns.map((c, i) => (
                <th key={c.key} className={`whitespace-nowrap px-3 py-2 font-semibold text-ink2 dark:text-[#9c9c9c] ${c.align === 'right' ? 'text-right' : 'text-left'}`}>
                  <button type="button" className="inline-flex items-center gap-1 hover:text-ink dark:hover:text-white" onClick={() => setSort((s) => (s && s.i === i ? (s.dir === -1 ? null : { i, dir: -1 }) : { i, dir: 1 }))}>
                    {c.label}
                    {sort?.i === i && <Icon name={sort.dir === 1 ? 'arrowUp' : 'arrowDown'} className="h-3 w-3" />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r, ri) => (
              <tr key={ri} className="border-t border-black/[0.06] hover:bg-brand-50/50 dark:border-white/[0.06] dark:hover:bg-white/[0.03]">
                {columns.map((c, ci) => (
                  <td key={c.key} className={`tnum max-w-[280px] truncate whitespace-nowrap px-3 py-1.5 text-ink dark:text-[#e5e5e5] ${c.align === 'right' ? 'text-right' : ''}`}>
                    {c.render ? c.render(r[ci]) : r[ci] === null || r[ci] === undefined ? '' : String(r[ci])}
                  </td>
                ))}
              </tr>
            ))}
            {view.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-6 text-center text-ink2">
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {(pages > 1 || (maxRows !== undefined && filtered.length > maxRows)) && (
        <div className="mt-2 flex items-center justify-between text-xs text-ink2 dark:text-[#9c9c9c]">
          <span>{maxRows !== undefined && filtered.length > maxRows ? `Preview shows the first ${maxRows} rows — the download includes all ${filtered.length.toLocaleString('en-IN')}.` : ''}</span>
          <span className="flex items-center gap-1">
            <Button size="sm" variant="ghost" disabled={p === 0} onClick={() => setPage(p - 1)}>
              Prev
            </Button>
            <span className="tnum">
              {p + 1} / {pages}
            </span>
            <Button size="sm" variant="ghost" disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>
              Next
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} aria-label="Loading" />;
}
