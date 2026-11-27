import type { Dataset, DashboardType } from '../lib/types';
import type { AllStates } from '../dashboards/state';
import type { ThemeName } from '../lib/theme';

export interface ViewerPayload {
  v: 1;
  type: DashboardType;
  ds: Dataset;
  states: AllStates;
  theme: ThemeName;
}

/** JSON that is safe to place inside a <script> tag. */
function scriptSafe(json: string): string {
  return json.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function escHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Fetches the paid offline viewer bundle and builds one self-contained, offline HTML file. */
export async function buildHtml(payload: ViewerPayload, token: string): Promise<Blob> {
  const res = await fetch('/api/viewer', { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(res.status === 401 ? 'Your download link has expired. Please contact support with your payment ID.' : 'Could not prepare the interactive file. Please try again.');
  const { js, css } = (await res.json()) as { js: string; css: string };
  const title = escHtml(payload.states[payload.type].title || 'Dashboard');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="generator" content="Sheet2Dash">
<style>${css.replace(/<\/style/gi, '<\\/style')}</style>
</head>
<body>
<div id="root"></div>
<script id="sheet2dash-data" type="application/json">${scriptSafe(JSON.stringify(payload))}</script>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`;
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
