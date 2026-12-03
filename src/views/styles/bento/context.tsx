import { createContext, useContext } from 'react';
import type { BentoPrefs } from './prefs';
import type { BentoTab } from './types';

export interface BentoApi {
  tab: BentoTab;
  go: (tab: BentoTab) => void;
  prefs: BentoPrefs;
  patchPrefs: (patch: Partial<BentoPrefs>) => void;
  /** Starts an executable/app by path; optionally collapses the panel like the classic Apps tab. */
  launch: (path: string, label: string, closePanel?: boolean) => void;
}

export const BentoContext = createContext<BentoApi | null>(null);

export function useBento(): BentoApi {
  const api = useContext(BentoContext);
  if (!api) {
    throw new Error('useBento must be used inside <BentoContext.Provider>');
  }
  return api;
}
