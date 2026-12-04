import type { CSSProperties } from 'react';
import type { StyleShellProps } from '../types';

/** The function props of the shell, wrapped so their identity never changes between renders. */
export type AuroraHandlers = Pick<
  StyleShellProps,
  | 'onVolumeChange'
  | 'onMicLevelChange'
  | 'onMicMuteToggle'
  | 'onBrightnessChange'
  | 'setCaffeineActive'
  | 'setDndActive'
  | 'onPlayPause'
  | 'onPrev'
  | 'onNext'
  | 'onSeek'
  | 'onSelectSession'
>;

export type TabId =
  | 'dashboard'
  | 'media'
  | 'performance'
  | 'apps'
  | 'wallpaper'
  | 'weather'
  | 'connect'
  | 'power'
  | 'terminal'
  | 'settings';

export type ToastFn = (message: string) => void;

/** Staggered entrance index consumed by `.au-view.active .au-rise`. */
export const rise = (i: number): CSSProperties => ({ '--i': i }) as CSSProperties;

export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.trunc(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.trunc(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Temperature coming from the host is always Celsius. */
export function formatTemp(celsius: number, fahrenheit: boolean): string {
  return fahrenheit ? `${Math.round((celsius * 9) / 5 + 32)}°F` : `${Math.round(celsius)}°C`;
}

export function formatRate(kbps: number): { value: string; unit: string } {
  if (kbps >= 1024) return { value: (kbps / 1024).toFixed(1), unit: 'MB/s' };
  return { value: kbps.toFixed(1), unit: 'KB/s' };
}
