import { useCallback, useState } from 'react';

export type AuroraModePref = 'dark' | 'light' | 'auto';
export type AuroraTint = 'art' | 'wallpaper' | 'canopy';

/** Look-and-feel knobs that only exist in this style (everything else lives in app Settings). */
export interface AuroraPrefs {
  mode: AuroraModePref;
  tint: AuroraTint;
  /** Colour vibrance pushed into the aurora, 0.5–1.5. */
  vib: number;
  /** Aurora drift speed multiplier, 0–3. */
  speed: number;
  /** Film grain opacity, 0–0.2. */
  grain: number;
  parallax: boolean;
  /** Lyric edge blur multiplier, 0–2. */
  lyricBlur: number;
}

export const DEFAULT_PREFS: AuroraPrefs = {
  mode: 'dark',
  tint: 'art',
  vib: 1,
  speed: 1,
  grain: 0.075,
  parallax: true,
  lyricBlur: 1,
};

const STORAGE_KEY = 'canopy.style.aurora.prefs';

const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

function load(): AuroraPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<Record<keyof AuroraPrefs, unknown>>;
    return {
      mode:
        p.mode === 'light' || p.mode === 'auto' || p.mode === 'dark' ? p.mode : DEFAULT_PREFS.mode,
      tint:
        p.tint === 'wallpaper' || p.tint === 'canopy' || p.tint === 'art'
          ? p.tint
          : DEFAULT_PREFS.tint,
      vib: num(p.vib, 0.5, 1.5, DEFAULT_PREFS.vib),
      speed: num(p.speed, 0, 3, DEFAULT_PREFS.speed),
      grain: num(p.grain, 0, 0.2, DEFAULT_PREFS.grain),
      parallax: typeof p.parallax === 'boolean' ? p.parallax : DEFAULT_PREFS.parallax,
      lyricBlur: num(p.lyricBlur, 0, 2, DEFAULT_PREFS.lyricBlur),
    };
  } catch (err) {
    console.warn('[aurora] could not read saved preferences', err);
    return DEFAULT_PREFS;
  }
}

export function useAuroraPrefs(): [AuroraPrefs, (patch: Partial<AuroraPrefs>) => void] {
  const [prefs, setPrefs] = useState<AuroraPrefs>(load);
  const update = useCallback((patch: Partial<AuroraPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch (err) {
        console.warn('[aurora] could not save preferences', err);
      }
      return next;
    });
  }, []);
  return [prefs, update];
}
