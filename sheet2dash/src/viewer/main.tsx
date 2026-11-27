import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { DashboardView } from '../dashboards/DashboardView';
import type { AllStates } from '../dashboards/state';
import type { ViewerPayload } from '../export/html';
import type { ThemeName } from '../lib/theme';

function Viewer({ payload }: { payload: ViewerPayload }) {
  const [states, setStates] = useState<AllStates>(payload.states);
  const [theme, setTheme] = useState<ThemeName>(payload.theme);
  return (
    <>
      <DashboardView ds={payload.ds} type={payload.type} states={states} setStates={setStates} preview={false} theme={theme} setTheme={setTheme} onModel={() => {}} />
      <footer className={`no-print flex items-center justify-between px-6 py-4 text-xs ${theme === 'dark' ? 'bg-[#0b0b0b] text-[#9c9c9c]' : 'bg-[#f6f7f9] text-[#666]'}`}>
        <span>
          {payload.ds.fileName} · {payload.ds.rows.length.toLocaleString('en-IN')} rows · works offline
        </span>
        <span className="flex items-center gap-3">
          <button type="button" className="underline" onClick={() => window.print()}>
            Print / save as PDF
          </button>
          <span>Made with Sheet2Dash</span>
        </span>
      </footer>
    </>
  );
}

const el = document.getElementById('sheet2dash-data');
const root = document.getElementById('root');
if (el && root) {
  const payload = JSON.parse(el.textContent || '{}') as ViewerPayload;
  createRoot(root).render(
    <StrictMode>
      <Viewer payload={payload} />
    </StrictMode>,
  );
}
