/** Chart tokens. Categorical order is fixed and CVD-validated — never cycle or regenerate it. */
export type ThemeName = 'light' | 'dark';

export interface Tokens {
  name: ThemeName;
  surface: string;
  page: string;
  text: string;
  text2: string;
  grid: string;
  axis: string;
  border: string;
  series: string[];
  seq: string[]; // light -> dark
  muted: string; // de-emphasized bars ("everything else")
  good: string;
  critical: string;
  upText: string;
  downText: string;
}

export const LIGHT: Tokens = {
  name: 'light',
  surface: '#ffffff',
  page: '#f9f9f9',
  text: '#191919',
  text2: '#666666',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  border: 'rgba(11,11,11,0.10)',
  series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  seq: ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'],
  muted: '#c9d3df',
  good: '#0aac23',
  critical: '#dc3c3d',
  upText: '#006c10',
  downText: '#c22a2b',
};

export const DARK: Tokens = {
  name: 'dark',
  surface: '#191919',
  page: '#0b0b0b',
  text: '#efefef',
  text2: '#9c9c9c',
  grid: '#303030',
  axis: '#474747',
  border: 'rgba(255,255,255,0.10)',
  series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  seq: ['#1b2a3d', '#0f4a96', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#b6d5f8'],
  muted: '#3a4452',
  good: '#0aac23',
  critical: '#eb6263',
  upText: '#53c556',
  downText: '#eb6263',
};

export const tokensFor = (t: ThemeName) => (t === 'dark' ? DARK : LIGHT);

/**
 * Stable color per category key, so a filter never repaints survivors.
 * Keys are assigned slots in first-seen order of the *unfiltered* ranking.
 */
export function colorMap(keys: string[], tokens: Tokens): Map<string, string> {
  const m = new Map<string, string>();
  keys.forEach((k, i) => m.set(k, i < tokens.series.length ? tokens.series[i] : tokens.muted));
  return m;
}
