import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ACCENTS, type BentoPrefs, type ThemeChoice } from './prefs';
import { clamp } from './storage';
import type { CssVars, Hsl } from './types';

export type { ThemeChoice };

export interface ThemeInfo {
  light: boolean;
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
  /** Resolved accent (nav thumb, buttons, toggles). */
  accent: Hsl;
  accentCss: string;
  warmCss: string;
  /** Hue shift applied to every card accent (Adaptive / non-default accent). */
  hshift: number;
  /** Dominant vivid hue sampled from the current cover. */
  album: Hsl;
}

export const ThemeContext = createContext<ThemeInfo | null>(null);

export function useBentoTheme(): ThemeInfo {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error('useBentoTheme must be used inside <ThemeContext.Provider>');
  }
  return theme;
}

/** Card accent colour for a hue — mirrors the `--wa` custom property used by CSS. */
export function cardColor(theme: ThemeInfo, hue: number, lightness = 66): string {
  return `hsl(${hue + theme.hshift} 62% ${theme.light ? 40 : lightness}%)`;
}

export function resolveHue(theme: ThemeInfo, hue: number | 'art'): number {
  return hue === 'art' ? theme.album.h : hue;
}

const DEFAULT_ALBUM: Hsl = { h: 112, s: 38, l: 60 };

const accentCache = new Map<string, Hsl | null>();

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rf) h = (gf - bf) / d + (gf < bf ? 6 : 0);
    else if (max === gf) h = (bf - rf) / d + 2;
    else h = (rf - gf) / d + 4;
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

/** Dominant vivid hue of an image, binned in 15° steps and weighted by saturation. */
function sampleAccent(img: HTMLImageElement): Hsl | null {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, 24, 24);
  const data = ctx.getImageData(0, 0, 24, 24).data;
  const bins = new Array<number>(24).fill(0);
  const sat = new Array<number>(24).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const { h, s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (s < 25 || l < 18 || l > 88) continue;
    const bin = Math.floor(h / 15) % 24;
    const weight = s * (1 - Math.abs(l - 55) / 60);
    bins[bin] += weight;
    sat[bin] += s * weight;
  }
  let best = 0;
  bins.forEach((v, i) => {
    if (v > bins[best]) best = i;
  });
  if (bins[best] <= 0) return null;
  return { h: best * 15 + 7.5, s: clamp(sat[best] / bins[best], 45, 78), l: 64 };
}

function loadAccent(url: string): Promise<Hsl | null> {
  const { promise, resolve } = Promise.withResolvers<Hsl | null>();
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      resolve(sampleAccent(img));
    } catch (error) {
      console.warn('[bento] cover art could not be sampled for the adaptive accent', error);
      resolve(null);
    }
  };
  img.onerror = () => {
    console.warn('[bento] cover art failed to load for the adaptive accent');
    resolve(null);
  };
  img.src = url;
  return promise;
}

/** Tracks the dominant hue of the current cover (falls back to Moss when unavailable). */
export function useAlbumAccent(artworkUrl: string | null): Hsl {
  const [album, setAlbum] = useState<Hsl>(DEFAULT_ALBUM);

  useEffect(() => {
    if (!artworkUrl) {
      setAlbum(DEFAULT_ALBUM);
      return;
    }
    const cached = accentCache.get(artworkUrl);
    if (cached !== undefined) {
      setAlbum(cached ?? DEFAULT_ALBUM);
      return;
    }
    let live = true;
    void loadAccent(artworkUrl).then((result) => {
      accentCache.set(artworkUrl, result);
      if (live) setAlbum(result ?? DEFAULT_ALBUM);
    });
    return () => {
      live = false;
    };
  }, [artworkUrl]);

  return album;
}

export interface ThemeState {
  info: ThemeInfo;
  vars: CssVars;
}

/** Bento keeps its own light/dark choice (`prefs.theme`); the app theme is never read or written. */
export function useThemeState(
  prefs: BentoPrefs,
  patchPrefs: (patch: Partial<BentoPrefs>) => void,
  artworkUrl: string | null,
  isPlaying: boolean,
): ThemeState {
  const album = useAlbumAccent(artworkUrl);
  const choice = prefs.theme;
  const light = choice === 'light';
  const accentIndex = Math.min(prefs.accent, ACCENTS.length - 1);

  return useMemo(() => {
    const preset = ACCENTS[accentIndex];
    let accent: Hsl = choice === 'adaptive' ? album : { h: preset.h, s: preset.s, l: preset.l };
    if (light) accent = { h: accent.h, s: Math.min(accent.s, 55), l: 38 };
    const hshift = choice === 'adaptive' || accentIndex > 0 ? (accent.h - 112) * 0.55 : 0;
    const accentCss = `hsl(${accent.h} ${accent.s}% ${light ? 40 : accent.l}%)`;
    const art = artworkUrl ? `url(${JSON.stringify(artworkUrl)})` : 'none';
    const vars: CssVars = {
      '--ah': accent.h,
      '--as': `${accent.s}%`,
      '--al': `${accent.l}%`,
      '--hshift': hshift,
      '--th': choice === 'adaptive' ? accent.h : light ? 112 : 138,
      '--r-card': `${prefs.radius}px`,
      '--r-panel': `${prefs.radius + 6}px`,
      '--blur': `${prefs.blur}px`,
      '--art': art,
      '--spin': isPlaying ? 'running' : 'paused',
    };
    const info: ThemeInfo = {
      light,
      choice,
      setChoice: (next) => patchPrefs({ theme: next }),
      accent,
      accentCss,
      warmCss: '#e07a5f',
      hshift,
      album,
    };
    return { info, vars };
  }, [
    accentIndex,
    choice,
    album,
    light,
    artworkUrl,
    prefs.radius,
    prefs.blur,
    isPlaying,
    patchPrefs,
  ]);
}
