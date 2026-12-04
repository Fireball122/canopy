import type { CSSProperties } from 'react';

/** Inline style that also accepts CSS custom properties (`--v`, `--h`, ...). */
export type CssVars = CSSProperties & Record<`--${string}`, string | number>;

export const WIDGET_IDS = [
  'media',
  'mixer',
  'cpu',
  'gpu',
  'ram',
  'gputemp',
  'fps',
  'net',
  'calendar',
  'weather',
  'toggles',
  'launch',
  'todo',
  'clip',
  'timer',
  'clock',
  'discord',
] as const;

export type WidgetId = (typeof WIDGET_IDS)[number];
export type WidgetSize = 'S' | 'M' | 'L';

export interface BoardItem {
  id: WidgetId;
  s: WidgetSize;
}

export type ProfileMap = Record<string, BoardItem[]>;

export const TAB_IDS = [
  'dashboard',
  'media',
  'performance',
  'apps',
  'wallpaper',
  'weather',
  'terminal',
  'connect',
  'power',
  'settings',
] as const;

export type BentoTab = (typeof TAB_IDS)[number];

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function isWidgetId(value: unknown): value is WidgetId {
  return typeof value === 'string' && (WIDGET_IDS as readonly string[]).includes(value);
}

export function isWidgetSize(value: unknown): value is WidgetSize {
  return value === 'S' || value === 'M' || value === 'L';
}
