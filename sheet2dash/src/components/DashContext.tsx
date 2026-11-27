import { createContext, useContext } from 'react';
import type { ThemeName, Tokens } from '../lib/theme';
import { LIGHT } from '../lib/theme';
import type { ExportModel } from '../lib/types';

export interface DashCtx {
  /** True on the website (watermark, row caps). False in the paid offline file. */
  preview: boolean;
  theme: ThemeName;
  tokens: Tokens;
  setTheme: (t: ThemeName) => void;
  /** Dashboards report what's on screen so Excel/PDF export matches it. */
  onModel: (m: ExportModel) => void;
}

export const DashContext = createContext<DashCtx>({
  preview: true,
  theme: 'light',
  tokens: LIGHT,
  setTheme: () => {},
  onModel: () => {},
});

export const useDash = () => useContext(DashContext);
