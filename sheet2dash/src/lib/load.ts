import type { RawSheet } from './schema';

/** Reads the file in a Web Worker so big workbooks don't freeze the page. Falls back to the main thread. */
export async function loadFile(file: File): Promise<RawSheet[]> {
  const buf = await file.arrayBuffer();
  try {
    return await new Promise<RawSheet[]>((resolve, reject) => {
      const worker = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        worker.terminate();
        if (e.data.ok) resolve(e.data.sheets);
        else reject(new UserError(e.data.error));
      };
      worker.onerror = (e) => {
        worker.terminate();
        reject(new Error(e.message || 'worker failed'));
      };
      worker.postMessage({ buf: buf.slice(0), name: file.name });
    });
  } catch (err) {
    if (err instanceof UserError) throw err;
    const { readWorkbook } = await import('./reader');
    return readWorkbook(buf, file.name);
  }
}

export class UserError extends Error {}
