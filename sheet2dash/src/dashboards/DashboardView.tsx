import type { Dataset, DashboardType, ExportModel } from '../lib/types';
import type { ThemeName } from '../lib/theme';
import { tokensFor } from '../lib/theme';
import { DashContext } from '../components/DashContext';
import type { AllStates } from './state';
import { PivotDashboard } from './PivotDashboard';
import { SlicerDashboard } from './SlicerDashboard';
import { PremiumDashboard } from './PremiumDashboard';

export interface DashboardViewProps {
  ds: Dataset;
  type: DashboardType;
  states: AllStates;
  setStates: (fn: (s: AllStates) => AllStates) => void;
  preview: boolean;
  theme: ThemeName;
  setTheme: (t: ThemeName) => void;
  onModel: (m: ExportModel) => void;
}

export function DashboardView({ ds, type, states, setStates, preview, theme, setTheme, onModel }: DashboardViewProps) {
  const tokens = tokensFor(theme);
  const setFor =
    <K extends keyof AllStates>(k: K) =>
    (p: Partial<AllStates[K]>) =>
      setStates((s) => ({ ...s, [k]: { ...s[k], ...p } }));
  return (
    <DashContext.Provider value={{ preview, theme, tokens, setTheme, onModel }}>
      <div className={`dashboard-canvas${theme === 'dark' ? ' dashboard-canvas-dark dark' : ''}`}>
        <div className="dashboard-content text-ink dark:text-[#efefef]">
          {type === 'pivot' && <PivotDashboard key="pivot" ds={ds} state={states.pivot} set={setFor('pivot')} />}
          {type === 'slicer' && <SlicerDashboard key="slicer" ds={ds} state={states.slicer} set={setFor('slicer')} />}
          {type === 'premium' && <PremiumDashboard key="premium" ds={ds} state={states.premium} set={setFor('premium')} />}
        </div>
      </div>
    </DashContext.Provider>
  );
}
