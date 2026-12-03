import type { TilingPrefs } from './context';
import { ACCENT_KEYS, PALETTE_KEYS } from './palettes';
import { clamp } from './util';

export const DEFAULT_PREFS: TilingPrefs = {
  palette: 'forest',
  accent: 'auto',
  custom: '#e07a5f',
  gap: 4,
  radius: 3,
  glass: 80,
  titlebars: true,
  scan: false,
  netmode: 'graph',
  appcat: 'all',
};

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === 'string');

/** Recent app ids: at most the 5 the shell keeps, each a bounded string. */
export const isRecentIds = (v: unknown): v is string[] =>
  isStringArray(v) && v.length <= 5 && v.every((s) => s.length <= 256);

/** Merge persisted values over the defaults, dropping anything malformed. */
export function sanitizePrefs(raw: Record<string, unknown>): TilingPrefs {
  const p = { ...DEFAULT_PREFS };
  if (
    typeof raw.palette === 'string' &&
    PALETTE_KEYS.includes(raw.palette as TilingPrefs['palette'])
  ) {
    p.palette = raw.palette as TilingPrefs['palette'];
  }
  const accents: string[] = ['auto', 'album', 'wall', 'custom', ...ACCENT_KEYS];
  if (typeof raw.accent === 'string' && accents.includes(raw.accent)) {
    p.accent = raw.accent as TilingPrefs['accent'];
  }
  if (typeof raw.custom === 'string' && /^#[0-9a-f]{6}$/i.test(raw.custom)) p.custom = raw.custom;
  if (typeof raw.gap === 'number') p.gap = clamp(raw.gap, 0, 14);
  if (typeof raw.radius === 'number') p.radius = clamp(raw.radius, 0, 8);
  if (typeof raw.glass === 'number') p.glass = clamp(raw.glass, 30, 100);
  if (typeof raw.titlebars === 'boolean') p.titlebars = raw.titlebars;
  if (typeof raw.scan === 'boolean') p.scan = raw.scan;
  if (raw.netmode === 'bars' || raw.netmode === 'graph') p.netmode = raw.netmode;
  if (typeof raw.appcat === 'string' && raw.appcat.length <= 64) p.appcat = raw.appcat;
  return p;
}
