import { useCallback, useEffect, useState } from 'react';
import { clamp, isRecord, readStored, writeStored } from './storage';

export type ThemeChoice = 'canopy' | 'light' | 'adaptive';

export interface BentoPrefs {
  /** Dark (default), light, or follow the album art. Per-style: never touches app settings. */
  theme: ThemeChoice;
  /** Index into ACCENTS. */
  accent: number;
  /** Card corner radius in px. */
  radius: number;
  /** Backdrop blur in px. */
  blur: number;
  guides: boolean;
  wiggle: boolean;
  sleep: boolean;
  perfMode: 'bars' | 'live' | 'cores';
}

export const DEFAULT_PREFS: BentoPrefs = {
  theme: 'canopy',
  accent: 0,
  radius: 24,
  blur: 26,
  guides: true,
  wiggle: true,
  sleep: true,
  perfMode: 'bars',
};

export const ACCENTS = [
  { name: 'Moss', h: 112, s: 38, l: 60 },
  { name: 'Coral', h: 14, s: 70, l: 64 },
  { name: 'Sky', h: 200, s: 65, l: 62 },
  { name: 'Amber', h: 40, s: 80, l: 60 },
  { name: 'Orchid', h: 300, s: 50, l: 68 },
] as const;

function loadPrefs(): BentoPrefs {
  const raw = readStored('prefs');
  if (!isRecord(raw)) return { ...DEFAULT_PREFS };
  const bool = (key: keyof BentoPrefs, fallback: boolean): boolean =>
    typeof raw[key] === 'boolean' ? raw[key] : fallback;
  const num = (key: keyof BentoPrefs, fallback: number, lo: number, hi: number): number =>
    typeof raw[key] === 'number' ? clamp(raw[key], lo, hi) : fallback;
  return {
    theme: raw.theme === 'light' || raw.theme === 'adaptive' ? raw.theme : 'canopy',
    accent: Math.round(num('accent', DEFAULT_PREFS.accent, 0, ACCENTS.length - 1)),
    radius: num('radius', DEFAULT_PREFS.radius, 12, 34),
    blur: num('blur', DEFAULT_PREFS.blur, 0, 44),
    guides: bool('guides', DEFAULT_PREFS.guides),
    wiggle: bool('wiggle', DEFAULT_PREFS.wiggle),
    sleep: bool('sleep', DEFAULT_PREFS.sleep),
    perfMode: raw.perfMode === 'live' || raw.perfMode === 'cores' ? raw.perfMode : 'bars',
  };
}

export function usePrefs(): [BentoPrefs, (patch: Partial<BentoPrefs>) => void] {
  const [prefs, setPrefs] = useState<BentoPrefs>(loadPrefs);

  useEffect(() => {
    writeStored('prefs', prefs);
  }, [prefs]);

  const patch = useCallback((change: Partial<BentoPrefs>) => {
    setPrefs((current) => ({ ...current, ...change }));
  }, []);

  return [prefs, patch];
}
