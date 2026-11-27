import { readWorkbook } from './reader';

self.onmessage = async (e: MessageEvent<{ buf: ArrayBuffer; name: string }>) => {
  try {
    const sheets = await readWorkbook(e.data.buf, e.data.name);
    (self as unknown as Worker).postMessage({ ok: true, sheets });
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
