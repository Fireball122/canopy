import {
  createContext,
  type MutableRefObject,
  useContext,
  useMemo,
  useSyncExternalStore,
} from 'react';
import type { InstalledAppItem, WallpaperEntry } from '../../../services/hostBridge';
import type { StyleShellProps } from '../types';
import type { AccentChoice, CanvasColors, PaletteKey } from './palettes';
import type { Spectrum } from './spectrum';
import type { History } from './telemetry';
import type { TickSnapshot, TickStore } from './tickStore';
import type { LyricLine, LyricsStatus } from './useLyrics';

export interface TilingPrefs {
  palette: PaletteKey;
  accent: AccentChoice;
  custom: string;
  gap: number;
  radius: number;
  glass: number;
  titlebars: boolean;
  scan: boolean;
  netmode: 'bars' | 'graph';
  appcat: string;
}

export type MsgKind = 'info' | 'ok' | 'warn';

export type PowerId = 'lock' | 'sleep' | 'hibernate' | 'signout' | 'restart' | 'shutdown';

/** Slowly-changing live data. Fast-changing values (spectrum, playhead) live elsewhere. */
export type TilingData = Pick<
  StyleShellProps,
  | 'stats'
  | 'media'
  | 'resolvedArtwork'
  | 'isMusicPlaying'
  | 'volume'
  | 'micVolume'
  | 'caffeineActive'
  | 'dndActive'
  | 'battery'
  | 'weather'
  | 'installedApps'
  | 'micMuted'
  | 'brightness'
  | 'weatherLoading'
> & {
  /** Dominant colours of the current album art (empty when unknown). */
  albumColors: string[];
  wallpapers: WallpaperEntry[];
  /** Dominant colours of the active wallpaper (empty when unknown). */
  wallColors: string[];
  tempUnit: 'celsius' | 'fahrenheit';
  lyrics: LyricLine[];
  lyricsStatus: LyricsStatus;
};

/** Wallpaper workspace filter + target display (shared between its toolbar and grid). */
export interface WallFilter {
  query: string;
  favOnly: boolean;
  /** Display the next click applies to (per-monitor mode only); null = every display. */
  monitor: string | null;
}

export interface TilingActions {
  setPref: <K extends keyof TilingPrefs>(key: K, value: TilingPrefs[K]) => void;
  toast: (text: string, icon?: string) => void;
  msg: (text: string, kind?: MsgKind) => void;
  launch: (app: InstalledAppItem) => void;
  playPause: () => void;
  next: () => void;
  prev: () => void;
  seek: (secs: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  setMic: (v: number) => void;
  toggleMicMute: () => void;
  setBrightness: (v: number) => void;
  toggleDnd: () => void;
  toggleAwake: () => void;
  snip: () => void;
  openPalette: (prefill?: string) => void;
  requestPower: (id: PowerId) => void;
  goWs: (i: number) => void;
  togglePin: (app: InstalledAppItem) => void;
  setSmooth: (on: boolean) => void;
  setTempUnit: (unit: 'celsius' | 'fahrenheit') => void;
  /** Applies a wallpaper; with `monitorId` only that display changes. */
  setWallpaper: (entry: WallpaperEntry, monitorId?: string) => void;
  selectSession: (id: string) => void;
  setAppQuery: (q: string) => void;
  /** Open the add-reminder overlay (date defaults to today). */
  openRemind: (date?: string) => void;
  refreshWallpapers: () => void;
  refreshWeather: () => void;
  /** Re-scans installed apps from the host. */
  rescanApps: () => void;
  /** Browse for an executable, remember it as a custom app and launch it. */
  addCustomApp: () => void;
  removeCustomApp: (app: InstalledAppItem) => void;
  toggleFavorite: (app: InstalledAppItem) => void;
  /** Browse for a wallpaper folder and reload the list. */
  pickWallpaperFolder: () => void;
  setWall: (patch: Partial<WallFilter>) => void;
}

export interface TilingMeta {
  prefs: TilingPrefs;
  colors: CanvasColors;
  accent: string;
  /** Album / wallpaper colours are currently driving the whole theme. */
  adaptive: boolean;
  smooth: boolean;
  recent: string[];
  pinnedIds: string[];
  favoriteIds: string[];
  wall: WallFilter;
  appQuery: string;
}

export interface PlayState {
  duration: number;
}

export interface LiveRefs {
  /** Latest raw FFT bands from the host (0–1). */
  getBands: () => readonly number[];
  spectrum: Spectrum;
  hist: History;
  panelOpen: MutableRefObject<boolean>;
  colors: MutableRefObject<CanvasColors>;
  sensitivity: MutableRefObject<number>;
}

export const DataCtx = createContext<TilingData | null>(null);
export const ActionsCtx = createContext<TilingActions | null>(null);
export const MetaCtx = createContext<TilingMeta | null>(null);
export const PlayCtx = createContext<PlayState | null>(null);
export const LiveCtx = createContext<LiveRefs | null>(null);

export const TickCtx = createContext<TickStore | null>(null);

function need<T>(v: T | null, name: string): T {
  if (v === null) throw new Error(`${name} used outside TilingShell`);
  return v;
}

export const useData = (): TilingData => need(useContext(DataCtx), 'DataCtx');
export const useActions = (): TilingActions => need(useContext(ActionsCtx), 'ActionsCtx');
export const useMeta = (): TilingMeta => need(useContext(MetaCtx), 'MetaCtx');
export const usePlay = (): PlayState => need(useContext(PlayCtx), 'PlayCtx');
export const useLive = (): LiveRefs => need(useContext(LiveCtx), 'LiveCtx');

export const useTickStore = (): TickStore => need(useContext(TickCtx), 'TickCtx');

/** Subscribe to a primitive selected from the tick store; re-renders only when the selection changes. */
export function useTick<T>(select: (t: TickSnapshot) => T): T {
  const store = useTickStore();
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

/** Playback position in seconds; re-renders on every position tick. */
export const usePosition = (): number => useTick((t) => t.position);

/** Current time floored to `granularityMs`; the Date changes only when that bucket changes. */
export function useNowDate(granularityMs: number): Date {
  const bucket = useTick((t) => Math.floor(t.nowMs / granularityMs) * granularityMs);
  return useMemo(() => new Date(bucket), [bucket]);
}
