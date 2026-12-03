import { useCallback, useState } from 'react';
import { CANOPY_ACCENT, clamp, type IslandTheme, warn } from './model';

const STORAGE_KEY = 'canopy.style.island.prefs';

export interface IslandFlags {
  /** expand the pill when the cursor lands on it */
  hover: boolean;
  /** snap back to the pill when the cursor leaves the expanded island */
  autoCollapse: boolean;
  /** volume / track / status droplets morph out of the pill */
  droplets: boolean;
  /** dock tooltips with shortcut hints */
  labels: boolean;
  /** open straight into the full panel when Canopy is summoned */
  expandOnSummon: boolean;
  /** keep a compact pill on screen while the panel is closed (instead of hiding the window) */
  stayPill: boolean;
}

export interface IslandNums {
  blur: number;
  radius: number;
  pillW: number;
  drop: number;
  mag: number;
}

export interface IslandLook {
  theme: IslandTheme;
  accent: string;
}

export interface IslandPrefs {
  flags: IslandFlags;
  nums: IslandNums;
  look: IslandLook;
}

export interface NumRange {
  min: number;
  max: number;
  step: number;
  unit: string;
  fix?: number;
}

export const NUM_RANGES: Record<keyof IslandNums, NumRange> = {
  blur: { min: 0, max: 48, step: 1, unit: 'px' },
  radius: { min: 16, max: 48, step: 1, unit: 'px' },
  pillW: { min: 200, max: 340, step: 2, unit: 'px' },
  drop: { min: 1.5, max: 6, step: 0.1, unit: 's', fix: 1 },
  mag: { min: 44, max: 84, step: 1, unit: 'px' },
};

const THEMES: readonly IslandTheme[] = ['canopy', 'adaptive', 'light'];

const DEFAULT_PREFS: IslandPrefs = {
  flags: {
    hover: true,
    autoCollapse: false,
    droplets: true,
    labels: true,
    expandOnSummon: true,
    stayPill: true,
  },
  nums: { blur: 28, radius: 34, pillW: 256, drop: 3.2, mag: 64 },
  look: { theme: 'canopy', accent: CANOPY_ACCENT },
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Raw shape of the persisted JSON; every leaf is re-checked before use. */
interface SavedPrefs {
  flags?: Partial<Record<keyof IslandFlags, unknown>>;
  nums?: Partial<Record<keyof IslandNums, unknown>>;
  look?: Partial<Record<keyof IslandLook, unknown>>;
}

/** Reads persisted prefs, keeping only well-typed fields; anything else falls back to defaults. */
function load(): IslandPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const saved = JSON.parse(raw) as SavedPrefs | null;

    const flags = { ...DEFAULT_PREFS.flags };
    for (const key of Object.keys(flags) as Array<keyof IslandFlags>) {
      const v = saved?.flags?.[key];
      if (typeof v === 'boolean') flags[key] = v;
    }

    const nums = { ...DEFAULT_PREFS.nums };
    for (const key of Object.keys(nums) as Array<keyof IslandNums>) {
      const v = saved?.nums?.[key];
      const r = NUM_RANGES[key];
      if (typeof v === 'number' && Number.isFinite(v)) nums[key] = clamp(v, r.min, r.max);
    }

    const look = { ...DEFAULT_PREFS.look };
    const theme = THEMES.find((t) => t === saved?.look?.theme);
    if (theme) look.theme = theme;
    const accent = saved?.look?.accent;
    if (typeof accent === 'string' && HEX_COLOR.test(accent)) look.accent = accent.toLowerCase();

    return { flags, nums, look };
  } catch (err) {
    warn('could not read saved preferences', err);
    return DEFAULT_PREFS;
  }
}

function save(prefs: IslandPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch (err) {
    warn('could not save preferences', err);
  }
}

export interface IslandPrefsApi {
  prefs: IslandPrefs;
  setFlag: (key: keyof IslandFlags, value?: boolean) => void;
  setNum: (key: keyof IslandNums, value: number) => void;
  setLook: (patch: Partial<IslandLook>) => void;
}

export function useIslandPrefs(): IslandPrefsApi {
  const [prefs, setPrefs] = useState<IslandPrefs>(load);

  const setFlag = useCallback((key: keyof IslandFlags, value?: boolean) => {
    setPrefs((prev) => {
      const next = { ...prev, flags: { ...prev.flags, [key]: value ?? !prev.flags[key] } };
      save(next);
      return next;
    });
  }, []);

  const setNum = useCallback((key: keyof IslandNums, value: number) => {
    setPrefs((prev) => {
      const next = { ...prev, nums: { ...prev.nums, [key]: value } };
      save(next);
      return next;
    });
  }, []);

  const setLook = useCallback((patch: Partial<IslandLook>) => {
    setPrefs((prev) => {
      const next = { ...prev, look: { ...prev.look, ...patch } };
      save(next);
      return next;
    });
  }, []);

  return { prefs, setFlag, setNum, setLook };
}
