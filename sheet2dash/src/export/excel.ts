import type { Dataset, ExportModel, ExportTable } from '../lib/types';
import { chartImage } from '../components/chartRegistry';

const BRAND = 'FF1757AC';
const HEAD_FONT = { bold: true, color: { argb: 'FFFFFFFF' } };

function sheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 28) || 'Sheet';
  let n = base;
  let i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}

function fmtFor(kind: ExportTable['kinds'][number], t: ExportTable): string | undefined {
  if (kind === 'percent') return '0.0%';
  if (kind === 'number') return t.numFmt ?? '#,##0.00';
  return undefined;
}

export async function buildExcel(ds: Dataset, model: ExportModel, background: string): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sheet2Dash';
  wb.created = new Date();
  const used = new Set<string>();

  /* Summary */
  const sum = wb.addWorksheet(sheetName('Dashboard', used), { views: [{ showGridLines: false }] });
  sum.getColumn(1).width = 34;
  sum.getColumn(2).width = 26;
  for (let c = 3; c <= 14; c++) sum.getColumn(c).width = 12;
  sum.getCell('A1').value = model.title;
  sum.getCell('A1').font = { bold: true, size: 18, color: { argb: 'FF191919' } };
  sum.getCell('A2').value = model.subtitle;
  sum.getCell('A2').font = { size: 11, color: { argb: 'FF666666' } };
  sum.getCell('A3').value = `Source: ${ds.fileName}${ds.sheetName ? ` › ${ds.sheetName}` : ''} · Generated ${new Date().toLocaleString('en-IN')}`;
  sum.getCell('A3').font = { size: 9, color: { argb: 'FF888888' } };
  let r = 5;
  if (model.filtersText.length) {
    sum.getCell(`A${r}`).value = 'Filters';
    sum.getCell(`A${r}`).font = { bold: true };
    r++;
    for (const f of model.filtersText) {
      sum.getCell(`A${r}`).value = f;
      sum.getCell(`A${r}`).font = { color: { argb: 'FF444444' } };
      r++;
    }
    r++;
  }
  const kpiHead = sum.getRow(r);
  kpiHead.getCell(1).value = 'Metric';
  kpiHead.getCell(2).value = 'Value';
  kpiHead.getCell(3).value = 'Note';
  [1, 2, 3].forEach((c) => {
    const cell = kpiHead.getCell(c);
    cell.font = HEAD_FONT;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
  });
  r++;
  for (const k of model.kpis) {
    const row = sum.getRow(r++);
    row.getCell(1).value = k.label;
    row.getCell(2).value = k.value;
    row.getCell(2).font = { bold: true };
    row.getCell(3).value = k.note ?? '';
    row.getCell(3).font = { color: { argb: 'FF666666' } };
    [1, 2, 3].forEach((c) => (row.getCell(c).border = { bottom: { style: 'hair', color: { argb: 'FFDDDDDD' } } }));
  }
  r += 2;

  // Charts as images, two per row band
  let col = 0;
  let bandTop = r;
  let bandRows = 0;
  for (const ch of model.charts) {
    const img = chartImage(ch.id, background);
    if (!img) continue;
    const w = 560;
    const h = Math.round((img.height / img.width) * w);
    const id = wb.addImage({ base64: img.url, extension: 'png' });
    const anchorCol = col === 0 ? 0 : 4.6;
    sum.getCell(bandTop, Math.floor(anchorCol) + 1).value = ch.title;
    sum.getCell(bandTop, Math.floor(anchorCol) + 1).font = { bold: true, size: 11 };
    sum.addImage(id, { tl: { col: anchorCol, row: bandTop + 0.4 }, ext: { width: w, height: h } }); // row index is 0-based: sits just under the title row
    bandRows = Math.max(bandRows, Math.ceil(h / 20) + 3);
    col++;
    if (col === 2) {
      col = 0;
      bandTop += bandRows + 1;
      bandRows = 0;
    }
  }

  /* Tables */
  for (const t of model.tables) {
    const ws = wb.addWorksheet(sheetName(t.name, used), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.addRow(t.headers);
    const head = ws.getRow(1);
    head.font = HEAD_FONT;
    head.alignment = { vertical: 'middle' };
    head.height = 20;
    t.headers.forEach((_, i) => (head.getCell(i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } }));
    const totals = new Set(t.totalRows ?? []);
    t.rows.forEach((vals, ri) => {
      const row = ws.addRow(vals.map((v) => (v === null ? null : v)));
      t.kinds.forEach((k, ci) => {
        const f = fmtFor(k, t);
        if (f) row.getCell(ci + 1).numFmt = f;
      });
      if (totals.has(ri)) {
        row.font = { bold: true };
        t.headers.forEach((_, i) => {
          const c = row.getCell(i + 1);
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F8' } };
          c.border = { top: { style: 'thin', color: { argb: 'FFB0B8C4' } } };
        });
      }
    });
    t.headers.forEach((h, i) => {
      let w = h.length;
      for (const v of t.rows.slice(0, 500)) {
        const s = v[i] === null ? '' : typeof v[i] === 'number' ? (v[i] as number).toFixed(2) : String(v[i]);
        if (s.length > w) w = s.length;
      }
      ws.getColumn(i + 1).width = Math.min(60, Math.max(10, w + 3));
    });
    if (t.rows.length && !t.totalRows?.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: t.headers.length } };
  }

  /* Data */
  const data = wb.addWorksheet(sheetName('Data', used), { views: [{ state: 'frozen', ySplit: 1 }] });
  const rows = model.rows.map((row) =>
    ds.columns.map((c, i) => {
      const v = row[i];
      if (v === null) return null;
      if (c.type === 'date') return new Date(v as number);
      return v;
    }),
  );
  if (rows.length) {
    data.addTable({
      name: 'FilteredData',
      ref: 'A1',
      headerRow: true,
      style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: ds.columns.map((c) => ({ name: c.name, filterButton: true })),
      rows,
    });
  } else {
    data.addRow(ds.columns.map((c) => c.name));
  }
  ds.columns.forEach((c, i) => {
    const colx = data.getColumn(i + 1);
    colx.width = Math.min(40, Math.max(10, c.name.length + 4));
    if (c.type === 'date') colx.numFmt = 'dd-mmm-yyyy';
    else if (c.type === 'number') {
      const ints = model.rows.slice(0, 5000).every((row) => row[i] === null || Number.isInteger(row[i]));
      colx.numFmt = c.percent ? '0.0%' : c.currency ? `"${c.currency}"#,##0.00` : ints ? '#,##0' : '#,##0.00';
    }
  });

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
