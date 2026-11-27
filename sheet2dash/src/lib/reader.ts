import Papa from 'papaparse';
import type { RawCell, RawSheet } from './schema';

export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_ROWS = 300_000;

function decodeText(buf: ArrayBuffer): string {
  let text = new TextDecoder('utf-8').decode(buf);
  const bad = (text.match(/�/g) ?? []).length;
  if (bad > 10) text = new TextDecoder('windows-1252').decode(buf);
  return text.replace(/^﻿/, '');
}

function readCsv(buf: ArrayBuffer, name: string): RawSheet[] {
  const text = decodeText(buf);
  const res = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy', dynamicTyping: false });
  if (res.data.length > MAX_ROWS + 50) throw new Error(`This file has more than ${MAX_ROWS.toLocaleString('en-IN')} rows. Please split it into smaller files.`);
  return [{ name: name.replace(/\.[^.]+$/, ''), grid: res.data as RawCell[][] }];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function excelCellValue(v: any): RawCell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'object') {
    if ('result' in v) return excelCellValue(v.result); // formula / shared formula
    if ('richText' in v && Array.isArray(v.richText)) return v.richText.map((t: any) => t.text).join('');
    if ('text' in v) return excelCellValue(v.text); // hyperlink
    if ('error' in v) return null;
  }
  return String(v);
}

async function readXlsx(buf: ArrayBuffer): Promise<RawSheet[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const sheets: RawSheet[] = [];
  wb.eachSheet((ws) => {
    if ((ws as any).state && (ws as any).state !== 'visible') return;
    const grid: RawCell[][] = [];
    let total = 0;
    ws.eachRow({ includeEmpty: false }, (row) => {
      total++;
      if (total > MAX_ROWS + 50) return;
      const vals = row.values as any[];
      const out: RawCell[] = [];
      for (let c = 1; c < vals.length; c++) {
        // Merged ranges repeat the master value in every cell — keep it only once.
        const cell = row.getCell(c) as any;
        if (cell.isMerged && cell.master && cell.master.address !== cell.address) out.push(null);
        else out.push(excelCellValue(vals[c]));
      }
      grid.push(out);
    });
    if (total > MAX_ROWS + 50) throw new Error(`Sheet "${ws.name}" has more than ${MAX_ROWS.toLocaleString('en-IN')} rows. Please split it into smaller files.`);
    if (grid.length) sheets.push({ name: ws.name, grid });
  });
  return sheets;
}

export async function readWorkbook(buf: ArrayBuffer, name: string): Promise<RawSheet[]> {
  if (buf.byteLength > MAX_FILE_BYTES) throw new Error('File is larger than 30 MB. Please remove unused sheets or split the file.');
  const lower = name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt') || lower.endsWith('.tsv')) return readCsv(buf, name);
  if (lower.endsWith('.xls')) throw new Error('Old .xls files are not supported. Open the file in Excel and use File → Save As → Excel Workbook (.xlsx).');
  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) {
    const head = new Uint8Array(buf.slice(0, 4));
    if (!(head[0] === 0x50 && head[1] === 0x4b)) throw new Error('This file is not a valid .xlsx workbook. It may be password-protected or saved in another format.');
    const sheets = await readXlsx(buf);
    if (!sheets.length) throw new Error('The workbook has no visible sheets with data.');
    return sheets;
  }
  throw new Error('Please upload an Excel (.xlsx) or CSV file.');
}
