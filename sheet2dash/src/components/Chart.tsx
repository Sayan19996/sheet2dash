import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, ScatterChart, TreemapChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';
import { registerChart } from './chartRegistry';
import { useDash } from './DashContext';

echarts.use([
  BarChart,
  LineChart,
  ScatterChart,
  TreemapChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  VisualMapComponent,
  MarkLineComponent,
  GraphicComponent,
  CanvasRenderer,
]);

export interface ChartClick {
  name: string;
  seriesName?: string;
  data: unknown;
  dataIndex: number;
}

interface Props {
  id: string;
  option: EChartsCoreOption;
  height?: number;
  onClick?: (p: ChartClick) => void;
  ariaLabel: string;
  watermark?: boolean;
}

export function Chart({ id, option, height = 300, onClick, ariaLabel, watermark = true }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;
  const { preview, tokens } = useDash();

  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: 'canvas' });
    inst.current = c;
    registerChart(id, c);
    c.on('click', (p) => clickRef.current?.(p as unknown as ChartClick));
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      registerChart(id, null);
      c.dispose();
      inst.current = null;
    };
  }, [id]);

  useEffect(() => {
    const c = inst.current;
    if (!c) return;
    const base: EChartsCoreOption = {
      backgroundColor: 'transparent',
      animationDuration: 300,
      animationDurationUpdate: 250,
      textStyle: { fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif', color: tokens.text2 },
    };
    const graphic = preview && watermark
      ? [
          {
            id: 'wm',
            type: 'text',
            left: 'center',
            top: 'middle',
            silent: true,
            z: 100,
            style: { text: 'PREVIEW', fill: tokens.text2, opacity: 0.09, font: '700 34px system-ui, sans-serif' },
          },
        ]
      : [];
    c.setOption({ ...base, ...option, graphic }, { notMerge: true });
  }, [option, preview, tokens, watermark]);

  return <div ref={el} role="img" aria-label={ariaLabel} style={{ height, width: '100%' }} />;
}
