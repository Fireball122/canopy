import type { CSSProperties } from 'react';
import type { IconName } from './icons';

export type IslandMode = 'pill' | 'drop' | 'full';
export type IslandTheme = 'canopy' | 'adaptive' | 'light';
export type RGB = [number, number, number];

/** CSS properties plus custom properties (`--foo`). */
export type CssVars = CSSProperties & { [key: `--${string}`]: string | number | undefined };

export interface SceneDef {
  id: string;
  name: string;
  icon: IconName;
}

export const SCENES: readonly SceneDef[] = [
  { id: 'dashboard', name: 'Dashboard', icon: 'grid' },
  { id: 'media', name: 'Media', icon: 'music' },
  { id: 'performance', name: 'Performance', icon: 'activity' },
  { id: 'apps', name: 'Apps', icon: 'window' },
  { id: 'wallpaper', name: 'Wallpaper', icon: 'image' },
  { id: 'weather', name: 'Weather', icon: 'cloudsun' },
  { id: 'connect', name: 'Connect', icon: 'wifi' },
  { id: 'power', name: 'Power', icon: 'power' },
  { id: 'settings', name: 'Settings', icon: 'sliders' },
  { id: 'terminal', name: 'Terminal', icon: 'terminal' },
];

/** Scenes always shown; the terminal scene is appended only when `showTerminalTab` is on. */
export const BASE_SCENE_COUNT = 9;

export const SCENE_DASHBOARD = 0;
export const SCENE_MEDIA = 1;
export const SCENE_PERFORMANCE = 2;
export const SCENE_APPS = 3;
export const SCENE_WALLPAPER = 4;
export const SCENE_WEATHER = 5;
export const SCENE_CONNECT = 6;
export const SCENE_POWER = 7;
export const SCENE_SETTINGS = 8;
export const SCENE_TERMINAL = 9;

export const CANOPY_ACCENT = '#74a86c';
export const ACCENT_SWATCHES = ['#74a86c', '#e07a5f', '#6cb4d6', '#b69cff', '#e6b450'] as const;

export const AURA: Record<'canopy' | 'light', [string, string, string]> = {
  canopy: ['#3f8a5d', '#74a86c', '#d9825f'],
  light: ['#a8d5a0', '#d8e8c0', '#f2c9a0'],
};

export const WARM_RGB: RGB = [224, 122, 95];

export const SHORTCUTS: ReadonlyArray<readonly [string, string]> = [
  ['Space', 'Open / collapse island'],
  ['Esc', 'Collapse to pill'],
  ['1 – 9', 'Jump to scene (0 opens Terminal when enabled)'],
  ['← →', 'Previous / next scene'],
  ['↑ ↓', 'Volume (droplet when collapsed)'],
  ['N', 'Peek live status droplet'],
  ['T', 'Cycle theme'],
  ['K', 'Play / pause'],
  [', .', 'Previous / next track'],
  ['/', 'Search apps'],
  ['Ctrl K', 'Command palette (also Ctrl P)'],
];

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const pad2 = (n: number): string => String(n).padStart(2, '0');

export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

export function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const parsed = [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  if (parsed.some((n) => Number.isNaN(n))) return [116, 168, 108];
  return [parsed[0], parsed[1], parsed[2]];
}

export const rgbToCss = (c: RGB): string => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

export const rgbToHex = (c: RGB): string =>
  `#${c.map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')).join('')}`;

export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** Accent shown for a theme; the light theme darkens it for contrast on paper glass. */
export function resolveAccent(theme: IslandTheme, canopyAccent: string, artAccent: string): RGB {
  const base = hexToRgb(theme === 'adaptive' ? artAccent : canopyAccent);
  return theme === 'light' ? mixRgb(base, [10, 30, 16], 0.38) : base;
}

export interface ArtPalette {
  /** three gradient anchors: light, mid, deep */
  colors: [string, string, string];
  /** brightened accent suited for UI on dark glass */
  accent: string;
}

/** Layered generative cover used until (or instead of) real artwork. */
export function generativeArt(colors: [string, string, string], rich: boolean): string {
  const [a, b, c] = colors;
  const sun = rich
    ? 'radial-gradient(circle at 68% 33%,rgba(255,255,255,.92) 0 9%,rgba(255,255,255,.35) 9.4% 15%,transparent 15.6%),linear-gradient(0deg,rgba(0,0,0,.5) 0 20%,transparent 20.2%),repeating-linear-gradient(0deg,transparent 0 6px,rgba(0,0,0,.1) 6px 8px),'
    : '';
  return `${sun}radial-gradient(120% 90% at 18% 14%,${a} 0%,transparent 58%),radial-gradient(90% 90% at 86% 82%,${b} 0%,transparent 62%),radial-gradient(55% 55% at 72% 26%,${c}dd,transparent 72%),linear-gradient(160deg,${b},${c})`;
}

export function cssUrl(src: string): string {
  return `url("${src.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`;
}

/** Path for a sparkline / area polyline inside a `w` x `h` box. */
export function sparkPath(
  values: readonly number[],
  w: number,
  h: number,
  max: number,
  close = false,
  min = 0,
): string {
  if (values.length < 2) return '';
  const top = max || Math.max(...values, 1);
  const range = top - min || 1;
  const d = values
    .map((v, i) => {
      const x = ((i / (values.length - 1)) * w).toFixed(1);
      const y = (h - clamp((v - min) / range, 0, 1) * (h - 3) - 1.5).toFixed(1);
      return `${i ? 'L' : 'M'}${x} ${y}`;
    })
    .join('');
  return close ? `${d}L${w} ${h}L0 ${h}Z` : d;
}

export function formatClock(date: Date, format: '12h' | '24h', seconds = false): string {
  const h = date.getHours();
  const m = pad2(date.getMinutes());
  const s = seconds ? `:${pad2(date.getSeconds())}` : '';
  if (format === '12h') return `${h % 12 || 12}:${m}${s} ${h < 12 ? 'AM' : 'PM'}`;
  return `${pad2(h)}:${m}${s}`;
}

export function warn(scope: string, err: unknown): void {
  console.warn(`[island] ${scope}`, err);
}
