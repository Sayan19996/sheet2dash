import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import { buildDataset, detectHeaderRow } from './lib/schema';
import type { RawSheet } from './lib/schema';
import type { ColType, Dataset, DashboardType, ExportModel } from './lib/types';
import { loadFile } from './lib/load';
import { sampleSheet } from './lib/sample';
import { defaultStates } from './dashboards/state';
import type { AllStates } from './dashboards/state';
import { DashboardView } from './dashboards/DashboardView';
import type { ThemeName } from './lib/theme';
import { tokensFor } from './lib/theme';
import { Button, Icon, Select, Spinner } from './components/ui';
import { DashboardAssistant } from './components/DashboardAssistant';
import { FALLBACK_PLANS, PaymentCancelled, cachedGrant, getConfig, purchase, recover, rupees } from './lib/payment';
import type { Grant, PayConfig } from './lib/payment';
import { fmtDate } from './lib/format';
import { LegalPage } from './pages/Legal';
import { SITE } from './config';

const TYPE_META: Record<DashboardType, { title: string; blurb: string; icon: string; features: string[] }> = {
  pivot: {
    title: 'Pivot Table Dashboard',
    blurb: 'Excel-style pivot with up to 3 row levels, columns, subtotals, % views and heatmap — plus charts.',
    icon: 'table',
    features: ['Rows × columns pivot with subtotals', 'Sum, average, count, min, max, distinct', '% of row / column / grand total', 'Heatmap shading + 2 auto charts'],
  },
  slicer: {
    title: 'Slicer Dashboard',
    blurb: 'Excel-style slicers on any column. Pick several values at once and every chart and KPI updates.',
    icon: 'filter',
    features: ['Unlimited slicers with search & counts', 'Multi-select + cascading filters', 'Click a bar to slice', 'Trend, breakdowns and data table'],
  },
  premium: {
    title: 'Premium Interactive Dashboard',
    blurb: 'Executive dashboard with drill-down, treemap, 80/20 analysis, heatmap, written insights and dark mode.',
    icon: 'spark',
    features: ['KPI cards with trend and % change', 'Drill-down across 3 levels', 'Treemap, 80/20, heatmap, scatter', 'Auto-written insights · dark mode'],
  },
};

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const h = () => setHash(window.location.hash);
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return hash.replace(/^#\/?/, '');
}

export default function App() {
  const route = useHashRoute();
  const [sheets, setSheets] = useState<RawSheet[] | null>(null);
  const [fileName, setFileName] = useState('');
  const [sheetIdx, setSheetIdx] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [overrides, setOverrides] = useState<Record<number, ColType>>({});
  const [stage, setStage] = useState<'home' | 'review' | 'dash'>('home');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<DashboardType>('premium');
  const [states, setStates] = useState<AllStates | null>(null);
  const [theme, setTheme] = useState<ThemeName>('light');
  const [pay, setPay] = useState<PayConfig>({ mock: false, keyId: '', ready: false, plans: FALLBACK_PLANS });
  const [downloadOpen, setDownloadOpen] = useState(false);
  const modelRef = useRef<ExportModel | null>(null);
  const onModel = useCallback((m: ExportModel) => {
    modelRef.current = m;
  }, []);

  useEffect(() => {
    getConfig().then(setPay);
  }, []);

  const built = useMemo(() => {
    if (!sheets) return null;
    const sheet = sheets[sheetIdx] ?? sheets[0];
    return buildDataset(sheet, fileName, headerRow, overrides);
  }, [sheets, sheetIdx, headerRow, overrides, fileName]);
  const ds: Dataset | null = built?.dataset ?? null;

  const openSheets = (list: RawSheet[], name: string) => {
    setSheets(list);
    setFileName(name);
    // Pick the sheet with the most rows
    const best = list.reduce((bi, s, i) => (s.grid.length > list[bi].grid.length ? i : bi), 0);
    setSheetIdx(best);
    setHeaderRow(detectHeaderRow(list[best].grid));
    setOverrides({});
    setStage('review');
  };

  const onFile = async (f: File) => {
    setError(null);
    setLoading(true);
    try {
      const list = await loadFile(f);
      openSheets(list, f.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setLoading(false);
    }
  };

  const startDash = () => {
    if (!ds) return;
    if (ds.rows.length === 0) {
      setError('No data rows found under the header row.');
      return;
    }
    setStates(defaultStates(ds));
    setStage('dash');
    window.scrollTo(0, 0);
  };

  if (route && ['terms', 'privacy', 'refund', 'contact'].includes(route)) return <LegalPage page={route as 'terms'} />;

  if (stage === 'dash' && ds && states) {
    const plan = pay.plans.find((p) => p.plan === type) ?? FALLBACK_PLANS.find((p) => p.plan === type)!;
    return (
      <div className={`workspace-page${theme === 'dark' ? ' workspace-page-dark dark' : ''}`}>
        <div className="workspace-frame">
          <header className="no-print sticky top-0 z-30 workspace-header">
            <div className="workspace-header-inner dashboard-header-inner">
              <div className="workspace-brand-group">
                <Logo onClick={() => setStage('home')} />
                <span className="workspace-file-meta" title={ds.fileName}>
                  {ds.fileName} · {ds.rows.length.toLocaleString('en-IN')} rows
                </span>
              </div>
              <nav className="workspace-dashboard-nav" aria-label="Dashboard type">
              {(['pivot', 'slicer', 'premium'] as DashboardType[]).map((t) => {
                const p = pay.plans.find((x) => x.plan === t);
                return (
                  <button key={t} type="button" onClick={() => setType(t)} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition ${type === t ? 'bg-brand-700 text-white' : 'text-ink2 hover:bg-black/5 dark:text-[#9c9c9c] dark:hover:bg-white/10'}`}>
                    <Icon name={TYPE_META[t].icon} />
                    {TYPE_META[t].title.replace(' Dashboard', '').replace('Premium Interactive', 'Premium')}
                    {p && <span className={`rounded px-1 text-[10px] ${type === t ? 'bg-white/20' : 'bg-black/5 dark:bg-white/10'}`}>{rupees(p.amount)}</span>}
                  </button>
                );
              })}
              </nav>
              <div className="workspace-actions">
                <Button size="sm" variant="ghost" onClick={() => setStage('review')}>
                  Edit columns
                </Button>
                <Button variant="primary" onClick={() => setDownloadOpen(true)}>
                  <Icon name="download" /> Download · {rupees(plan.amount)}
                </Button>
              </div>
            </div>
          </header>
          <main className="workspace-dashboard-main">
            <DashboardView ds={ds} type={type} states={states} setStates={(fn) => setStates((s) => (s ? fn(s) : s))} preview theme={theme} setTheme={setTheme} onModel={onModel} />
          </main>
          <DashboardAssistant ds={ds} dashboardType={type} setDashboardType={setType} states={states} setStates={(next) => setStates(next)} theme={theme} setTheme={setTheme} assistantReady={pay.assistantReady} />
          <Footer />
          {downloadOpen && <DownloadModal ds={ds} type={type} states={states} theme={theme} pay={pay} model={() => modelRef.current} onClose={() => setDownloadOpen(false)} />}
        </div>
      </div>
    );
  }

  if (stage === 'review' && sheets && built) {
    return (
      <ReviewStep
        sheets={sheets}
        sheetIdx={sheetIdx}
        setSheetIdx={(i) => {
          setSheetIdx(i);
          setHeaderRow(detectHeaderRow(sheets[i].grid));
          setOverrides({});
        }}
        headerRow={headerRow}
        setHeaderRow={(r) => {
          setHeaderRow(r);
          setOverrides({});
        }}
        ds={built.dataset}
        notes={built.notes}
        overrides={overrides}
        setOverride={(i, t) => setOverrides((o) => ({ ...o, [i]: t }))}
        onBack={() => setStage('home')}
        onContinue={startDash}
        error={error}
      />
    );
  }

  return <Home onFile={onFile} onSample={() => openSheets([sampleSheet()], 'Sample sales data.xlsx')} loading={loading} error={error} plans={pay.plans} />;
}

/* ------------------------------------------------------------------ home */

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2 font-semibold tracking-tight text-ink dark:text-white">
      <img src="/favicon.svg" alt="" className="h-7 w-7" />
      {SITE.name}
    </button>
  );
}

function Home({ onFile, onSample, loading, error, plans }: { onFile: (f: File) => void; onSample: () => void; loading: boolean; error: string | null; plans: PayConfig['plans'] }) {
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const chooseFile = () => input.current?.click();
  const dropFile = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };

  return (
    <div className="landing-page" id="home">
      <div className="landing-frame">
        <header className="landing-header">
          <Logo />
          <nav className="landing-nav" aria-label="Main navigation">
            <a href="#home">Home</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <button type="button" className="landing-nav-cta" onClick={chooseFile}>
            Start with a file <Icon name="upload" />
          </button>
        </header>
        <main>
          <section className="landing-hero" aria-labelledby="landing-title">
            <div className="landing-hero-grid">
              <div className="hero-aside">
                <span className="hero-number">01</span>
                <h2>From rows and columns to real clarity.</h2>
                <p>Bring your spreadsheet. Leave with a story your whole team can understand.</p>
                <div className="hero-aside-note">
                  <Icon name="shield" />
                  <span>Your spreadsheet rows stay on your device.</span>
                </div>
              </div>
              <div className="hero-art-wrap" aria-hidden="true">
                <div className="hero-art-note">
                  <strong>Less spreadsheet.</strong>
                  <span>More “aha!” moments.</span>
                </div>
                <img src="/hero-illustration.svg" alt="" className="hero-art" />
                <div className="hero-art-stat">
                  <span className="hero-stat-dot" />
                  <span><strong>One file</strong><small>Countless insights</small></span>
                </div>
              </div>
              <div className="hero-main-copy">
                <p className="hero-eyebrow">YOUR DATA, REIMAGINED</p>
                <h1 id="landing-title">Turn <span>Excel &amp; CSV</span> into meaningful dashboards.</h1>
                <p className="hero-description">Turn Excel and CSV files into beautiful, interactive dashboards—no formulas, no setup, no spreadsheet upload.</p>
                <div className="hero-actions">
                  <button type="button" className="landing-button landing-button-primary" disabled={loading} onClick={chooseFile}>
                    {loading ? <Spinner /> : 'Build my dashboard'}
                    {!loading && <span aria-hidden="true">↗</span>}
                  </button>
                  <button type="button" className="landing-button landing-button-secondary" disabled={loading} onClick={onSample}>
                    Explore sample
                  </button>
                </div>
                <p className="hero-reassurance"><Icon name="check" /> Free preview · Your file stays local</p>
              </div>
            </div>

            <div
              className={`landing-dropzone${drag ? ' is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={(e) => {
                if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDrag(false);
              }}
              onDrop={dropFile}
              aria-describedby="upload-hint"
            >
              <input ref={input} type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
              <div className="dropzone-copy">
                <span className="dropzone-icon">{loading ? <Spinner /> : <Icon name="upload" />}</span>
                <span>
                  <strong>{loading ? 'Reading your file…' : drag ? 'Drop it like it’s hot' : 'Have a spreadsheet ready?'}</strong>
                  <small id="upload-hint">{loading ? 'Your file is being read locally in your browser.' : 'Drop it here or choose a file · .xlsx, .xlsm or .csv · up to 30 MB'}</small>
                </span>
              </div>
              <button type="button" className="landing-button landing-button-upload" disabled={loading} onClick={chooseFile}>
                Choose a file
              </button>
              {error && <p role="alert" className="landing-upload-error">{error}</p>}
            </div>
            <div className="hero-bottom-note"><span /> No account needed <span /> Your file never leaves your browser <span /> Ready in seconds</div>
          </section>

          <section id="features" className="landing-section landing-featured" aria-labelledby="features-title">
            <div className="landing-section-heading">
              <span className="section-index">02 / PICK YOUR POINT OF VIEW</span>
              <h2 id="features-title">Three ways to see the whole picture.</h2>
              <p>Start with the same spreadsheet. Find the view that brings your next decision into focus.</p>
            </div>
            <div className="landing-feature-grid">
              {(['pivot', 'slicer', 'premium'] as DashboardType[]).map((t, i) => {
                const meta = TYPE_META[t];
                return (
                  <article key={t} className={`landing-feature-card feature-card-${i + 1}`}>
                    <div className="feature-card-top">
                      <span className="feature-icon"><Icon name={meta.icon} /></span>
                      <span className="feature-card-number">0{i + 1}</span>
                    </div>
                    <h3>{meta.title}</h3>
                    <p>{meta.blurb}</p>
                    <ul>
                      {meta.features.slice(0, 3).map((feature) => (
                        <li key={feature}><Icon name="check" />{feature}</li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </section>

          <section id="how-it-works" className="landing-process" aria-labelledby="process-title">
            <div className="landing-section-heading process-heading">
              <span className="section-index">03 / A SIMPLE WORKFLOW</span>
              <h2 id="process-title">Your next “aha” is three steps away.</h2>
            </div>
            <div className="process-steps">
              <article><span>01</span><h3>Bring your data</h3><p>Choose an Excel or CSV file. It is parsed locally and never uploaded.</p></article>
              <article><span>02</span><h3>Make it yours</h3><p>Pick a dashboard, explore charts, apply filters, and follow the insights.</p></article>
              <article><span>03</span><h3>Take it with you</h3><p>Download an interactive HTML dashboard, an Excel report, and a PDF.</p></article>
            </div>
          </section>

          <section id="pricing" className="landing-section landing-pricing" aria-labelledby="pricing-title">
            <div className="landing-section-heading">
              <span className="section-index">04 / PREVIEW FIRST</span>
              <h2 id="pricing-title">The insight is free. Pay to take it with you.</h2>
              <p>Explore every dashboard before you buy. Each download includes HTML, Excel, and PDF versions.</p>
            </div>
            <div className="landing-pricing-grid">
              {(['pivot', 'slicer', 'premium'] as DashboardType[]).map((t) => {
                const p = plans.find((x) => x.plan === t);
                const meta = TYPE_META[t];
                return (
                  <article key={t} className={`landing-price-card${t === 'premium' ? ' is-featured' : ''}`}>
                    <div className="price-card-top">
                      <span className="feature-icon"><Icon name={meta.icon} /></span>
                      {t === 'premium' && <span className="price-badge">Most complete</span>}
                    </div>
                    <h3>{meta.title}</h3>
                    <p className="price-description">{meta.blurb}</p>
                    <div className="price-amount">{p ? rupees(p.amount) : '—'} <small>/ download</small></div>
                    <ul>
                      {meta.features.map((feature) => (
                        <li key={feature}><Icon name="check" />{feature}</li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="landing-section landing-faq" aria-labelledby="faq-title">
            <div className="landing-section-heading">
              <span className="section-index">05 / GOOD TO KNOW</span>
              <h2 id="faq-title">Questions, answered.</h2>
            </div>
            <div className="landing-faq-grid">
              {[
                ['Does my spreadsheet get uploaded?', 'No. Your file and rows stay in your browser. If you opt into the AI assistant, your prompt and limited dashboard metadata are sent to Google Gemini; rows and cell values are not included automatically.'],
                ['Can I try before paying?', 'Yes. Build and explore a complete dashboard preview for free. Payment is only needed to unlock downloads.'],
                ['What files are supported?', 'Excel .xlsx and .xlsm files, plus CSV and TSV. Files can be up to 30 MB and 300,000 rows.'],
              ].map(([q, a]) => (
                <article key={q}><h3>{q}</h3><p>{a}</p></article>
              ))}
            </div>
          </section>
        </main>
        <Footer />
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="landing-footer">
      <div className="landing-footer-inner">
        <span>© {new Date().getFullYear()} {SITE.name} <small>· Made for clearer decisions.</small></span>
        <nav aria-label="Legal">
          <a href="#/terms">Terms</a>
          <a href="#/privacy">Privacy</a>
          <a href="#/refund">Refunds</a>
          <a href="#/contact">Contact</a>
        </nav>
      </div>
    </footer>
  );
}

/* ---------------------------------------------------------------- review */

function ReviewStep(p: {
  sheets: RawSheet[];
  sheetIdx: number;
  setSheetIdx: (i: number) => void;
  headerRow: number;
  setHeaderRow: (r: number) => void;
  ds: Dataset;
  notes: string[];
  overrides: Record<number, ColType>;
  setOverride: (i: number, t: ColType) => void;
  onBack: () => void;
  onContinue: () => void;
  error: string | null;
}) {
  const { ds } = p;
  const sample = (ci: number) => {
    const c = ds.columns[ci];
    const vals: string[] = [];
    for (const r of ds.rows) {
      const v = r[ci];
      if (v === null) continue;
      const s = c.type === 'date' ? fmtDate(v as number) : String(v);
      if (!vals.includes(s)) vals.push(s);
      if (vals.length >= 3) break;
    }
    return vals.join(', ');
  };
  const typeLabel: Record<ColType, string> = { number: 'Number (measure)', date: 'Date', string: 'Text (category)' };
  return (
    <div className="workspace-page">
      <div className="workspace-frame">
        <header className="workspace-header no-print">
          <div className="workspace-header-inner review-header-inner">
            <div className="workspace-brand-group">
              <Logo onClick={p.onBack} />
              <span className="workspace-step-label">01 / DATA CHECK</span>
            </div>
            <Button className="workspace-back-button" variant="ghost" onClick={p.onBack}>
              <Icon name="back" /> Choose another file
            </Button>
          </div>
        </header>
        <main className="review-main">
          <div className="review-heading">
            <span className="section-index">CHECK YOUR SPREADSHEET</span>
            <h1>Make sure everything looks right.</h1>
            <p>We detected your columns and data types. Review them, make any fixes, then create the dashboard.</p>
          </div>
          <div className="review-toolbar">
          {p.sheets.length > 1 && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-ink2">Sheet</span>
              <Select ariaLabel="Sheet" className="!w-56" value={String(p.sheetIdx)} onChange={(v) => p.setSheetIdx(Number(v))} options={p.sheets.map((s, i) => ({ value: String(i), label: `${s.name} (${s.grid.length.toLocaleString('en-IN')} rows)` }))} />
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-ink2">Header row</span>
            <input type="number" min={1} max={50} value={p.headerRow + 1} onChange={(e) => p.setHeaderRow(Math.max(0, Math.min(49, Number(e.target.value) - 1)))} className="h-9 w-24 rounded-lg border border-black/10 px-2.5 text-sm" />
          </label>
          <div className="review-data-count">
            <b className="text-ink">{ds.rows.length.toLocaleString('en-IN')}</b> rows · <b className="text-ink">{ds.columns.length}</b> columns
          </div>
          <div className="review-toolbar-action">
            <Button variant="primary" size="lg" onClick={p.onContinue} disabled={!ds.rows.length}>
              Build dashboard →
            </Button>
          </div>
        </div>
        {p.notes.map((n) => (
          <p key={n} className="review-note mt-3 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
            <Icon name="info" /> {n}
          </p>
        ))}
        {!ds.columns.some((c) => c.type === 'number') && <p className="review-warning mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">No number columns found — dashboards will count rows. If a column like Amount shows as Text, change it to Number below.</p>}
        {p.error && <p className="review-error mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-[#b42324]">{p.error}</p>}
        <div className="review-table-wrap">
          <table className="review-table w-full text-sm">
            <thead className="bg-black/[0.03] text-left text-xs text-ink2">
              <tr>
                <th className="px-4 py-2 font-semibold">Column</th>
                <th className="px-4 py-2 font-semibold">Type</th>
                <th className="hidden px-4 py-2 font-semibold md:table-cell">Sample values</th>
                <th className="px-4 py-2 text-right font-semibold">Distinct</th>
              </tr>
            </thead>
            <tbody>
              {ds.columns.map((c, i) => (
                <tr key={i} className="border-t border-black/[0.06]">
                  <td className="max-w-[220px] truncate px-4 py-2 font-medium text-ink" title={c.name}>
                    {c.name}
                    {c.currency && <span className="ml-1 text-xs text-ink2">({c.currency})</span>}
                  </td>
                  <td className="px-4 py-1.5">
                    <Select ariaLabel={`Type of ${c.name}`} className="!h-8 !w-44 text-xs" value={c.type} onChange={(v) => p.setOverride(i, v)} options={(['string', 'number', 'date'] as ColType[]).map((t) => ({ value: t, label: typeLabel[t] }))} />
                    {p.overrides[i] && <span className="ml-2 text-[11px] text-brand-600">changed</span>}
                  </td>
                  <td className="hidden max-w-[320px] truncate px-4 py-2 text-xs text-ink2 md:table-cell">{sample(i)}</td>
                  <td className="tnum px-4 py-2 text-right text-xs text-ink2">{c.cardinality > 10000 ? '10,000+' : c.cardinality.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </main>
        <Footer />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- download */

function DownloadModal({ ds, type, states, theme, pay, model, onClose }: { ds: Dataset; type: DashboardType; states: AllStates; theme: ThemeName; pay: PayConfig; model: () => ExportModel | null; onClose: () => void }) {
  const plan = pay.plans.find((p) => p.plan === type) ?? FALLBACK_PLANS.find((p) => p.plan === type)!;
  const [grant, setGrant] = useState<Grant | null>(() => cachedGrant(type));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mockAsk, setMockAsk] = useState<((ok: boolean) => void) | null>(null);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [pid, setPid] = useState('');
  const bg = tokensFor(theme).surface;
  const base = (states[type].title || 'dashboard').replace(/[^\p{L}\p{N} _.-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'dashboard';

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const doPay = async () => {
    setErr(null);
    setBusy('pay');
    try {
      const g = await purchase(type, {
        confirmMock: (amount) =>
          new Promise<boolean>((resolve) => {
            void amount;
            setMockAsk(() => (ok: boolean) => {
              setMockAsk(null);
              resolve(ok);
            });
          }),
      });
      setGrant(g);
    } catch (e) {
      if (!(e instanceof PaymentCancelled)) setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const doRecover = async () => {
    setErr(null);
    setBusy('recover');
    try {
      setGrant(await recover(type, pid));
      setRecoverOpen(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const dl = async (kind: 'html' | 'xlsx' | 'pdf') => {
    if (!grant) return;
    const m = model();
    if (!m && kind !== 'html') return setErr('The dashboard is still loading — try again in a second.');
    setErr(null);
    setBusy(kind);
    try {
      const { saveBlob } = await import('./export/save');
      if (kind === 'html') {
        const { buildHtml } = await import('./export/html');
        saveBlob(await buildHtml({ v: 1, type, ds, states, theme }, grant.token), `${base}.html`);
      } else if (kind === 'xlsx') {
        const { buildExcel } = await import('./export/excel');
        saveBlob(await buildExcel(ds, m!, bg), `${base}.xlsx`);
      } else {
        const { buildPdf } = await import('./export/pdf');
        saveBlob(await buildPdf(ds, m!, bg), `${base}.pdf`);
      }
    } catch (e) {
      setErr((e as Error).message || 'Download failed');
    } finally {
      setBusy(null);
    }
  };

  const dlAll = async () => {
    for (const k of ['html', 'xlsx', 'pdf'] as const) {
      await dl(k);
      await new Promise((r) => setTimeout(r, 400));
    }
  };

  const Item = ({ k, title, desc }: { k: 'html' | 'xlsx' | 'pdf'; title: string; desc: string }): ReactNode => (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-black/10 p-3">
      <div>
        <div className="text-sm font-semibold text-ink">{title}</div>
        <div className="text-xs text-ink2">{desc}</div>
      </div>
      {grant ? (
        <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => dl(k)}>
          {busy === k ? <Spinner className="h-3.5 w-3.5" /> : <Icon name="download" className="h-3.5 w-3.5" />} Download
        </Button>
      ) : (
        <Icon name="lock" className="h-4 w-4 text-ink2" />
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="dl-title" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 id="dl-title" className="text-lg font-semibold text-ink">
              {grant ? 'Your downloads are ready' : `Download ${TYPE_META[type].title}`}
            </h2>
            <p className="mt-0.5 text-sm text-ink2">{grant ? `Paid · link valid until ${new Date(grant.expiresAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Exactly what you see now — with your current filters and settings.'}</p>
          </div>
          <button type="button" onClick={onClose} disabled={!!busy} className="rounded p-1 text-ink2 hover:bg-black/5" aria-label="Close">
            <Icon name="x" />
          </button>
        </div>

        <div className="mt-4 space-y-2">
          <Item k="html" title="Interactive dashboard (.html)" desc="Works offline in any browser — filters, slicers, drill-down all keep working" />
          <Item k="xlsx" title="Excel report (.xlsx)" desc="Summary with charts, every table, and the filtered data as an Excel table" />
          <Item k="pdf" title="PDF report (.pdf)" desc="Print-ready summary with KPIs, charts and tables" />
        </div>

        {err && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-[#b42324]">
            {err}
          </p>
        )}

        {mockAsk && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <b>Test mode</b> — payments are mocked (MOCK_PAYMENTS=true). No money will be charged.
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="primary" onClick={() => mockAsk(true)}>
                Simulate successful payment
              </Button>
              <Button size="sm" onClick={() => mockAsk(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        <div className="mt-5">
          {grant ? (
            <Button variant="primary" size="lg" className="w-full" disabled={!!busy} onClick={dlAll}>
              {busy ? <Spinner className="h-4 w-4" /> : <Icon name="download" />} Download all three
            </Button>
          ) : (
            <>
              <Button variant="primary" size="lg" className="w-full" disabled={!!busy || (!pay.ready && !pay.mock)} onClick={doPay}>
                {busy === 'pay' ? <Spinner className="h-4 w-4" /> : <Icon name="lock" />} Pay {rupees(plan.amount)} & download
              </Button>
              {!pay.ready && !pay.mock && <p className="mt-2 text-center text-xs text-[#b42324]">Payments are not configured on this server yet.</p>}
              <p className="mt-2 text-center text-xs text-ink2">Secure payment by Razorpay · UPI, cards, netbanking, wallets · receipt by email</p>
              <div className="mt-3 text-center">
                <button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => setRecoverOpen((o) => !o)}>
                  Already paid but lost the download?
                </button>
              </div>
              {recoverOpen && (
                <div className="mt-2 flex gap-2">
                  <input value={pid} onChange={(e) => setPid(e.target.value)} placeholder="Payment ID, e.g. pay_29QQoUBi66xm2f" className="h-9 min-w-0 flex-1 rounded-lg border border-black/10 px-2.5 text-sm" />
                  <Button disabled={!pid.trim() || !!busy} onClick={doRecover}>
                    {busy === 'recover' ? <Spinner className="h-4 w-4" /> : 'Restore'}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
        <p className="mt-4 text-center text-[11px] text-ink2">
          Your spreadsheet rows stay on this device. Optional AI chat sends your prompt and limited dashboard metadata to Google Gemini only after consent. By paying you agree to the <a href="#/terms" target="_blank" rel="noreferrer" className="underline">Terms</a> and <a href="#/refund" target="_blank" rel="noreferrer" className="underline">Refund policy</a>.
        </p>
      </div>
    </div>
  );
}
