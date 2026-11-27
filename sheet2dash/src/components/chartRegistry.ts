import type { ECharts } from 'echarts/core';

/** Chart instances on screen, so exporters can grab images of exactly what the user sees. */
const registry = new Map<string, ECharts>();

export function registerChart(id: string, chart: ECharts | null) {
  if (chart) registry.set(id, chart);
  else registry.delete(id);
}

export function chartImage(id: string, background: string): { url: string; width: number; height: number } | null {
  const c = registry.get(id);
  if (!c || c.isDisposed()) return null;
  // Hide the preview watermark while capturing a paid export.
  const opt = c.getOption() as { graphic?: unknown[] };
  const hadWatermark = Array.isArray(opt.graphic) && opt.graphic.length > 0;
  if (hadWatermark) c.setOption({ graphic: [{ id: 'wm', $action: 'remove' }] } as never);
  const url = c.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: background });
  const width = c.getWidth();
  const height = c.getHeight();
  if (hadWatermark) c.setOption({ graphic: opt.graphic } as never);
  return { url, width, height };
}
