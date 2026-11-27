# Sheet2Dash

Upload an Excel/CSV file → get a **Pivot Table dashboard**, a **Slicer dashboard** (multi-select, cascading filters, click-to-slice) or a **Premium interactive dashboard** (KPI deltas, drill-down, treemap, 80/20, heatmap, scatter, auto-written insights, dark mode). Preview is free; **payment (Razorpay) unlocks the download**: an offline interactive `.html`, an Excel report (`.xlsx`) and a PDF.

Files are parsed **in the browser** (Web Worker). Spreadsheet data never reaches the server. The server only handles payments and hands out the paid offline viewer.

## Stack

| Part | Tech |
|---|---|
| Frontend | React 19 + Vite 8 + Tailwind 4, ECharts 6 |
| File reading | ExcelJS (`.xlsx/.xlsm`), PapaParse (`.csv`) |
| Exports | ExcelJS (styled workbook + chart images), jsPDF + autotable, self-contained HTML viewer |
| Backend | Cloudflare Pages Functions (`functions/api/*`) |
| Payments | Razorpay Orders API + Standard Checkout, server-side signature check, webhook |

## How the paywall works

1. `POST /api/order {plan}` creates a Razorpay order. **The price comes from server env vars**, never from the browser.
2. Checkout runs; `POST /api/verify` checks the HMAC signature, then re-fetches the order and payment from Razorpay (right plan, right amount, `captured`, and captures it if only `authorized`).
3. The server returns a signed download token (HMAC, default 2 h).
4. `GET /api/viewer` returns the offline dashboard bundle **only with a valid token**. That bundle is compiled into the Function. It is not a public file.
5. "Already paid?" lets a buyer restore the download within 7 days using just their `pay_…` ID.

Known limit: the Excel and PDF files are built in the browser from data the user already has. Someone with developer tools could rebuild them without paying. The offline interactive HTML can't be rebuilt that way, because its viewer only comes from the server. That's the main paid file. The on-screen preview has a watermark and shows only 100 rows of the raw table.

## Run locally

```bash
npm install
cp .dev.vars.example .dev.vars      # set TOKEN_SECRET, GEMINI_API_KEY and MOCK_PAYMENTS=true
npm run build
npm run pages:dev                   # http://127.0.0.1:8788  (UI + API, mock payments)
npm test                            # parser, engine, pivot totals, tokens, Razorpay HMAC
```

## Dashboard assistant

The optional dashboard chat uses Google's Gemini 3.5 Flash-Lite free tier. Create a key at [Google AI Studio](https://aistudio.google.com/apikey), then set it as a Cloudflare Pages secret (never add it to source code or browser settings):

```bash
npx wrangler pages secret put GEMINI_API_KEY --project-name sheet2dash
```

The API is proxied through `/api/assistant`, applies only validated dashboard-setting changes, and has a best-effort in-memory limit of 10 requests per IP per minute per Pages Function instance. For stronger protection, configure a Cloudflare WAF rate-limiting rule for `/api/assistant`. Before the first request, users must consent to sending their prompt, column names/types, and dashboard settings to Google. Spreadsheet rows and unique values are not included in the assistant context. Google's free-tier terms may allow submitted prompts to be used to improve its products; users should not include sensitive information. Free-tier availability and request limits are controlled by Google and may change.

## Search engine indexing

The deployed landing page includes a canonical URL, social metadata, and WebApplication structured data. `public/robots.txt` allows crawling of public pages and points crawlers to `public/sitemap.xml`; the sitemap lists the canonical homepage. If you connect a custom domain, update the canonical and social URLs in `index.html` and the sitemap URL in both files before deploying.

To request indexing, add the production URL to [Google Search Console](https://search.google.com/search-console/), complete its ownership verification, submit `https://sheet2dash-442.pages.dev/sitemap.xml`, and use URL Inspection to request indexing of the homepage. Google decides whether and when to index a site; submission is not a guarantee of inclusion or ranking.

For hot-reload UI work, run `npm run pages:dev` in one terminal and `npm run dev` in another (Vite proxies `/api` to 8788).

## Go live on Cloudflare Pages

1. **Razorpay:** create an account and finish KYC. Copy the Key ID and Key Secret (start with Test Mode keys). In *Settings → Payment Capture*, turn on **automatic capture**.
2. **Edit `src/config.ts`:** business name, support email, phone, address. Razorpay checks that the Terms, Privacy, Refund and Contact pages exist (`/#/terms`, `/#/privacy`, `/#/refund`, `/#/contact`). Have the policy text reviewed.
3. **Create the Pages project and set config:**
   ```bash
   npx wrangler login
   npx wrangler pages project create sheet2dash
   # wrangler.toml → RAZORPAY_KEY_ID (public) and prices in paise
   npx wrangler pages secret put RAZORPAY_KEY_SECRET
   npx wrangler pages secret put TOKEN_SECRET            # openssl rand -base64 48
   npx wrangler pages secret put RAZORPAY_WEBHOOK_SECRET
   npm run deploy
   ```
   Never set `MOCK_PAYMENTS` in production. The server only accepts mock payments when it is exactly `"true"`.
4. **Webhook (recommended):** Razorpay → *Settings → Webhooks* → `https://<your-domain>/api/webhook`, events `payment.captured`, `order.paid`, `refund.processed`, with the same secret as `RAZORPAY_WEBHOOK_SECRET`.
5. **Order records (optional):** `npx wrangler kv namespace create ORDERS`, then uncomment the KV block in `wrangler.toml`. Verify and webhook will store every paid order.
6. **Rate limiting:** add a Cloudflare WAF rate-limit rule on `/api/order` and `/api/verify` (for example 20 requests per minute per IP).
7. Do one real ₹1 test payment with live keys (temporarily set `PRICE_PIVOT=100`), then refund it from the Razorpay dashboard.

## Changing prices

Edit `PRICE_PIVOT`, `PRICE_SLICER` and `PRICE_PREMIUM` (paise) in `wrangler.toml`, or in the Pages dashboard under environment variables. Then redeploy. The UI reads prices from `/api/config`.

## Project map

```
src/lib/schema.ts        type detection (₹/Rs/lakh formats, dd/mm dates, ID columns), header-row + "Total"-row detection
src/lib/engine.ts        filters, aggregation (sum/avg/min/max/count/distinct), top-N + Other, pivot with subtotals
src/dashboards/*         the three dashboards + shared filter bar, slicers, date presets (incl. Indian FY)
src/export/*             HTML (offline viewer), Excel, PDF builders
src/viewer/main.tsx      entry for the paid offline file (built separately, embedded into the Function)
functions/api/*          config, order, verify, viewer, webhook
```

## Limits to know

- `.xls` (Excel 97-2003) is not supported. Users are asked to re-save the file as `.xlsx`. Max file size is 30 MB and max rows is 3 lakh.
- PDF fonts are Latin-only: ₹ prints as "Rs.", and Hindi or other non-Latin labels won't render in the PDF. They work fine in the HTML and Excel files.
- Excel and PDF capture the charts on the tab you're viewing. For Premium, export from Overview, Breakdown or Explore depending on what you want.
- Excel charts are embedded as images. They are not native Excel charts.
