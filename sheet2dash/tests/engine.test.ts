import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, parseDate, buildDataset, detectHeaderRow } from '../src/lib/schema';
import { applyFilters, getDim, getMeasure, grouped, measurer, pivot, total, pickMeasure, pickDims, listDims } from '../src/lib/engine';
import { fmtNumber } from '../src/lib/format';
import { sampleSheet } from '../src/lib/sample';
import { hmacHex, safeEqual, signToken, verifyToken } from '../functions/_lib/crypto';
import { onRequestPost as assistantRequest } from '../functions/api/assistant';
import { applyAssistantPlan, buildAssistantContext } from '../src/lib/assistant';
import { defaultStates } from '../src/dashboards/state';

test('parseNumber handles Indian formats, currency, negatives and percent', () => {
  assert.equal(parseNumber('₹1,23,456.50')?.value, 123456.5);
  assert.equal(parseNumber('₹1,23,456.50')?.currency, '₹');
  assert.equal(parseNumber('Rs. 500')?.value, 500);
  assert.equal(parseNumber('(1,200)')?.value, -1200);
  assert.equal(parseNumber('-3.5')?.value, -3.5);
  assert.equal(parseNumber('12.5%')?.value, 0.125);
  assert.equal(parseNumber('$ 99')?.currency, '$');
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber('12-03-2026'), null);
  assert.equal(parseNumber('1,2'), null);
});

test('parseDate handles dd/mm, ISO, month names and rejects impossible dates', () => {
  assert.equal(parseDate('05/03/2026', 'dmy'), Date.UTC(2026, 2, 5));
  assert.equal(parseDate('05/03/2026', 'mdy'), Date.UTC(2026, 4, 3));
  assert.equal(parseDate('2026-03-05'), Date.UTC(2026, 2, 5));
  assert.equal(parseDate('5-Mar-2026'), Date.UTC(2026, 2, 5));
  assert.equal(parseDate('Mar 5, 2026'), Date.UTC(2026, 2, 5));
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('hello world'), null);
});

test('header detection skips title rows; totals rows are dropped; types inferred', () => {
  const grid = [
    ['Quarterly sales report', null, null],
    [null, null, null],
    ['Date', 'Region', 'Amount'],
    ['01/04/2026', 'North', '₹1,000'],
    ['15/04/2026', 'South', '₹2,500.50'],
    ['20/05/2026', 'North', '₹500'],
    ['Total', null, '₹4,000.50'],
  ];
  const h = detectHeaderRow(grid);
  assert.equal(h, 2);
  const { dataset, notes } = buildDataset({ name: 'S', grid }, 'f.xlsx', h);
  assert.equal(dataset.rows.length, 3);
  assert.equal(notes.length, 1);
  assert.deepEqual(dataset.columns.map((c) => c.type), ['date', 'string', 'number']);
  assert.equal(dataset.columns[2].currency, '₹');
  assert.equal(dataset.rows[1][2], 2500.5);
});

test('ID-like integer columns become categories', () => {
  const grid = [['Order ID', 'Year', 'Qty'], ...Array.from({ length: 20 }, (_, i) => [1000 + i, 2024 + (i % 3), i + 1])];
  const { dataset } = buildDataset({ name: 'S', grid }, 'f.xlsx', 0);
  assert.deepEqual(dataset.columns.map((c) => c.type), ['string', 'string', 'number']);
});

test('aggregations, filters and pivot totals are consistent', () => {
  const { dataset: ds } = buildDataset(sampleSheet(), 'sample.xlsx', 0);
  assert.equal(ds.rows.length, 4200);
  const m = getMeasure(ds, pickMeasure(ds));
  assert.equal(m.label, 'Revenue');
  const mz = measurer(m, 'sum');
  const all = total(ds.rows, mz)!;
  const region = getDim(ds, 'c:2')!;
  const byRegion = grouped(ds.rows, region, mz);
  assert.equal(Math.round(byRegion.reduce((s, b) => s + (b.value ?? 0), 0)), Math.round(all));
  // Top-N with Other still sums to the total
  const state = getDim(ds, 'c:3')!;
  const top = grouped(ds.rows, state, mz, { top: 5 });
  assert.equal(top.length, 5);
  assert.ok(top[4].other);
  assert.equal(Math.round(top.reduce((s, b) => s + (b.value ?? 0), 0)), Math.round(all));
  // Filter
  const north = applyFilters(ds, { 'c:2': ['North'] }, null);
  assert.equal(Math.round(total(north, mz)!), Math.round(byRegion.find((b) => b.key === 'North')!.value!));
  // Pivot grand total and subtotals
  const cat = getDim(ds, 'c:4')!;
  const year = getDim(ds, 'd:0:year')!;
  const pv = pivot(ds.rows, [region, cat], year, mz, 'value');
  assert.equal(Math.round(pv.grand(null)!), Math.round(all));
  const sumCols = pv.colKeys.reduce((s, k) => s + (pv.grand(k) ?? 0), 0);
  assert.equal(Math.round(sumCols), Math.round(all));
  assert.equal(Math.round(pv.sub('North', null)!), Math.round(byRegion.find((b) => b.key === 'North')!.value!));
  // Averages are computed from rows, not averaged averages
  const avg = measurer(m, 'avg');
  const pva = pivot(ds.rows, [region], null, avg, 'label');
  assert.equal(Math.round(pva.grand(null)!), Math.round(all / ds.rows.length));
  // Date range filter
  const ranged = applyFilters(ds, {}, { col: 0, from: Date.UTC(2026, 0, 1), to: Date.UTC(2026, 11, 31) });
  assert.ok(ranged.length > 0 && ranged.length < ds.rows.length);
  assert.ok(pickDims(ds).includes('c:2'));
});

test('Indian compact formatting', () => {
  assert.equal(fmtNumber(12345678, { compact: true, currency: '₹' }), '₹1.23 Cr');
  assert.equal(fmtNumber(250000, { compact: true }), '2.5 L');
  assert.equal(fmtNumber(1500000, { compact: true, currency: '$' }), '$1.5M');
  assert.equal(fmtNumber(1234567, { currency: '₹', ascii: true }), 'Rs. 12,34,567');
});

test('download tokens: signature, tamper and expiry', async () => {
  const secret = 'x'.repeat(40);
  const t = await signToken(secret, { plan: 'premium', oid: 'order_1', pid: 'pay_1', exp: Math.floor(Date.now() / 1000) + 60 });
  assert.equal((await verifyToken(secret, t))?.plan, 'premium');
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ plan: 'premium', oid: 'o', pid: 'p', exp: 9999999999 })).toString('base64url');
  assert.equal(await verifyToken(secret, `${forged}.${sig}`), null);
  assert.equal(await verifyToken('y'.repeat(40), t), null);
  const old = await signToken(secret, { plan: 'pivot', oid: 'o', pid: 'p', exp: 1 });
  assert.equal(await verifyToken(secret, old), null);
  assert.ok(body.length > 10);
});

test('razorpay signature matches the documented HMAC', async () => {
  // Razorpay: hmac_sha256(order_id + "|" + payment_id, key_secret)
  const { createHmac } = await import('node:crypto');
  const expected = createHmac('sha256', 'secret').update('order_ABC|pay_XYZ').digest('hex');
  assert.equal(await hmacHex('secret', 'order_ABC|pay_XYZ'), expected);
  assert.ok(safeEqual(expected, expected));
  assert.ok(!safeEqual(expected, expected.replace(/.$/, '0')));
});

test('merged title row repeated across cells is not taken as the header', () => {
  const t = 'ACME Sales Register';
  const grid = [[t, t, t, t], [], ['Date', 'Zone', 'Qty', 'Amount'], ['01/04/2026', 'North', 3, 300], ['02/04/2026', 'South', 4, 400]];
  assert.equal(detectHeaderRow(grid), 2);
});

test('currency is picked up from the column name', () => {
  const grid = [['Dept', 'Amount (INR)', 'Qty'], ['A', '1,000', 2], ['B', '2,000', 3]];
  const { dataset } = buildDataset({ name: 'S', grid }, 'f.csv', 0);
  assert.equal(dataset.columns[1].currency, '₹');
  assert.equal(dataset.columns[2].currency, undefined);
});

test('assistant context includes schema and settings but never spreadsheet rows or cell values', () => {
  const { dataset } = buildDataset(sampleSheet(), 'private-sales.xlsx', 0);
  const context = buildAssistantContext(dataset, 'premium', defaultStates(dataset));
  const serialized = JSON.stringify(context);
  assert.equal(serialized.includes('private-sales.xlsx'), false);
  assert.equal(serialized.includes('West'), false);
  assert.equal(serialized.includes('North'), false);
  assert.ok(context.columns.some((column) => column.name === 'Region'));
});

test('assistant applies valid filter settings and rejects unknown filter values', () => {
  const { dataset } = buildDataset(sampleSheet(), 'sample.xlsx', 0);
  const states = defaultStates(dataset);
  const region = listDims(dataset).find((dimension) => dimension.label === 'Region')!;
  const revenue = dataset.columns.find((column) => column.name === 'Revenue')!;
  const plan = {
    reply: 'Updated the sales view.',
    changes: {
      dashboardType: 'slicer' as const,
      measureId: `m:${revenue.index}`,
      aggregation: 'sum' as const,
      timeGrain: 'month' as const,
      filters: [{ dimensionId: region.id, values: ['West'] }],
    },
  };
  const applied = applyAssistantPlan(dataset, 'premium', states, 'light', plan);
  assert.equal(applied.dashboardType, 'slicer');
  assert.equal(applied.states.slicer.measure, `m:${revenue.index}`);
  assert.deepEqual(applied.states.slicer.filters[region.id], ['West']);
  assert.equal(applied.states.slicer.bucket, 'month');
  assert.deepEqual(applied.errors, []);

  const invalid = applyAssistantPlan(dataset, 'slicer', applied.states, 'light', {
    reply: 'Applied.',
    changes: { filters: [{ dimensionId: region.id, values: ['not a real region'] }] },
  });
  assert.deepEqual(invalid.states.slicer.filters[region.id], []);
  assert.ok(invalid.errors.some((error) => error.includes('was not found')));
});

test('assistant endpoint keeps the Gemini key server-side and sends only bounded context', async () => {
  const { dataset } = buildDataset(sampleSheet(), 'private-sales.xlsx', 0);
  const context = buildAssistantContext(dataset, 'premium', defaultStates(dataset));
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  globalThis.fetch = async (input, init) => {
    fetchCount += 1;
    assert.equal(new URL(String(input)).hostname, 'generativelanguage.googleapis.com');
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), 'test-secret');
    assert.equal(String(input).includes('test-secret'), false);
    const sent = JSON.parse(String(init?.body));
    const serialized = JSON.stringify(sent);
    assert.equal(serialized.includes('private-sales.xlsx'), false);
    assert.equal(serialized.includes('West'), false);
    assert.equal(serialized.includes('North'), false);
    assert.deepEqual(sent.generationConfig.responseSchema.properties.changes.properties.premium.properties.topN, {
      type: 'INTEGER',
      description: 'Choose one of 5, 10, 15, or 20.',
    });
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Updated.', changes: { theme: 'dark' } }) }] } }],
    }), { status: 200 });
  };
  try {
    const env = {
      RAZORPAY_KEY_ID: '',
      RAZORPAY_KEY_SECRET: '',
      TOKEN_SECRET: '',
      GEMINI_API_KEY: 'test-secret',
    };
    const send = () => assistantRequest({
      request: new Request('https://sheet2dash.test/api/assistant', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
        body: JSON.stringify({ message: 'Switch to dark mode', context, history: [] }),
      }),
      env,
    } as Parameters<typeof assistantRequest>[0]);
    const response = await send();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { plan: { reply: 'Updated.', changes: { theme: 'dark' } } });
    for (let i = 0; i < 9; i += 1) assert.equal((await send()).status, 200);
    assert.equal((await send()).status, 429);
    assert.equal(fetchCount, 10);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
