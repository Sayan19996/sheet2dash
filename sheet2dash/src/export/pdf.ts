import type { Dataset, ExportModel } from '../lib/types';
import { chartImage } from '../components/chartRegistry';

/** jsPDF's built-in fonts are Latin-1 only. */
function latin(s: string): string {
  return s
    .replace(/₹\s?/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[›»]/g, '>')
    .replace(/·/g, '|')
    .replace(/[^\x00-\xFF]/g, '?');
}

function cellText(v: string | number | null, kind: 'text' | 'number' | 'percent'): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') {
    if (kind === 'percent') return `${(v * 100).toFixed(1)}%`;
    return v.toLocaleString('en-IN', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 });
  }
  return latin(String(v));
}

export async function buildPdf(ds: Dataset, model: ExportModel, background: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;
  const ink: [number, number, number] = [25, 25, 25];
  const ink2: [number, number, number] = [102, 102, 102];

  // Header band
  doc.setFillColor(23, 87, 172);
  doc.rect(0, 0, W, 6, 'F');
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(latin(model.title), M, 40, { maxWidth: W - 2 * M });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...ink2);
  doc.text(latin(model.subtitle), M, 58);
  doc.setFontSize(8);
  doc.text(latin(`Source: ${ds.fileName}${ds.sheetName ? ` > ${ds.sheetName}` : ''}  |  Generated ${new Date().toLocaleString('en-IN')}`), M, 72);
  let y = 86;
  if (model.filtersText.length) {
    doc.setFontSize(9);
    doc.setTextColor(...ink);
    const txt = doc.splitTextToSize(latin(`Filters: ${model.filtersText.join('  |  ')}`), W - 2 * M);
    doc.text(txt, M, y);
    y += txt.length * 11 + 4;
  }

  // KPI boxes
  const kpis = model.kpis.slice(0, 4);
  if (kpis.length) {
    const gap = 10;
    const bw = (W - 2 * M - gap * (kpis.length - 1)) / kpis.length;
    kpis.forEach((k, i) => {
      const x = M + i * (bw + gap);
      doc.setDrawColor(225, 225, 225);
      doc.setFillColor(250, 250, 250);
      doc.roundedRect(x, y, bw, 54, 6, 6, 'FD');
      doc.setFontSize(8);
      doc.setTextColor(...ink2);
      doc.text(latin(k.label), x + 10, y + 15, { maxWidth: bw - 20 });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(...ink);
      doc.text(latin(k.value), x + 10, y + 35, { maxWidth: bw - 20 });
      doc.setFont('helvetica', 'normal');
      if (k.note) {
        doc.setFontSize(8);
        doc.setTextColor(...ink2);
        doc.text(latin(k.note), x + 10, y + 47, { maxWidth: bw - 20 });
      }
    });
    y += 70;
  }

  // Charts, two per row
  const colW = (W - 2 * M - 16) / 2;
  let col = 0;
  let rowH = 0;
  for (const ch of model.charts) {
    const img = chartImage(ch.id, background);
    if (!img) continue;
    // Wide charts (full-width cards on screen) get a full row in the PDF so labels stay legible.
    const wide = img.width > 900;
    if (wide && col === 1) {
      col = 0;
      y += rowH + 8;
      rowH = 0;
    }
    let w = wide ? W - 2 * M : colW;
    let h = (img.height / img.width) * w;
    if (h > H - 2 * M - 30) {
      h = H - 2 * M - 30;
      w = (img.width / img.height) * h;
    }
    if (y + h + 20 > H - M) {
      doc.addPage();
      y = M;
      col = 0;
      rowH = 0;
    }
    const x = M + col * (colW + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...ink);
    doc.text(latin(ch.title), x, y + 10, { maxWidth: wide ? W - 2 * M : colW });
    doc.setFont('helvetica', 'normal');
    doc.addImage(img.url, 'PNG', x, y + 16, w, h, undefined, 'FAST');
    rowH = Math.max(rowH, h + 26);
    col += wide ? 2 : 1;
    if (col >= 2) {
      col = 0;
      y += rowH + 8;
      rowH = 0;
    }
  }
  if (col === 1) y += rowH + 8;

  // Tables
  const MAX_ROWS = 1500;
  for (const t of model.tables) {
    if (y > H - M - 80) {
      doc.addPage();
      y = M;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...ink);
    doc.text(latin(t.name), M, y + 10);
    const totals = new Set(t.totalRows ?? []);
    const body = t.rows.slice(0, MAX_ROWS).map((r) => r.map((v, i) => cellText(v, t.kinds[i])));
    autoTable(doc, {
      startY: y + 18,
      head: [t.headers.map(latin)],
      body,
      margin: { left: M, right: M },
      styles: { fontSize: t.headers.length > 10 ? 6.5 : 8, cellPadding: 3, textColor: ink, lineColor: [230, 230, 230], lineWidth: 0.5 },
      headStyles: { fillColor: [23, 87, 172], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 249, 251] },
      columnStyles: Object.fromEntries(t.kinds.map((k, i) => [i, { halign: k === 'text' ? 'left' : 'right' }])),
      didParseCell: (d) => {
        if (d.section === 'body' && totals.has(d.row.index)) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = [238, 242, 248];
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
    if (t.rows.length > MAX_ROWS) {
      doc.setFontSize(8);
      doc.setTextColor(...ink2);
      doc.text(`Showing ${MAX_ROWS} of ${t.rows.length} rows. The Excel download has all of them.`, M, y - 12);
    }
  }

  // Footer
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(...ink2);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 16, { align: 'right' });
    doc.text('Made with Sheet2Dash', M, H - 16);
  }
  return doc.output('blob');
}
