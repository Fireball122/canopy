import { createContext, type MutableRefObject, type RefObject, useContext } from 'react';
import type {
  BatteryStatus,
  InstalledAppItem,
  MediaInfo,
  SystemStats,
} from '../../../services/hostBridge';
import type { WeatherData } from '../../../services/weather';
import type { IconName } from './icons';
import type { ArtPalette, IslandMode, IslandTheme, RGB } from './model';
import type { IslandFlags, IslandLook, IslandNums, IslandPrefs } from './useIslandPrefs';
import type { LyricsState } from './useLyrics';

/** Slow-changing live data handed down by the host shell (everything except per-frame feeds). */
export interface IslandData {
  stats: SystemStats;
  media: MediaInfo;
  resolvedArtwork: string | null;
  isMusicPlaying: boolean;
  effectiveDuration: number;
  volume: number;
  micVolume: number;
  micMuted: boolean;
  brightness: number;
  caffeineActive: boolean;
  dndActive: boolean;
  battery: BatteryStatus | null;
  weather: WeatherData;
  currentTime: Date;
  installedApps: InstalledAppItem[];
  weatherLoading: boolean;
}

/** Stable callbacks into the host shell (identity never changes). */
export interface IslandActions {
  playPause: () => void;
  prev: () => void;
  next: () => void;
  seek: (secs: number) => void;
  selectSession: (id: string) => void;
  setVolume: (v: number) => void;
  setMicLevel: (v: number) => void;
  toggleMicMute: () => void;
  setCaffeine: (on: boolean) => void;
  setDnd: (on: boolean) => void;
  setBrightness: (v: number) => void;
  refreshWeather: () => void;
}

/** Per-frame feeds kept out of React state; read inside rAF callbacks. */
export interface LiveData {
  bands: readonly number[];
  /** last reported playback position (s) and the time it was reported */
  pos: number;
  at: number;
  playing: boolean;
}

export interface AudioFx {
  /** smoothed 40-band spectrum, 0..1 */
  fft: Float32Array;
  /** 0..1 bass-hit envelope */
  kick: number;
  /** seconds of accumulated playback motion */
  t: number;
}

export interface Telemetry {
  cpu: number[];
  gpu: number[];
  ram: number[];
  down: number[];
  up: number[];
}

export interface TrackView {
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork: string | null;
  palette: ArtPalette;
  source: string;
  hasTrack: boolean;
}

export type IslandNotif =
  | { type: 'volume'; v: number }
  | {
      type: 'info';
      title: string;
      sub: string;
      tag: string;
      color: string;
      icon?: IconName;
      letter?: string;
      /** scene opened when the droplet is clicked */
      go?: number;
    };

export type FrameCallback = (dt: number, ts: number) => void;

export interface IslandContextValue {
  data: IslandData;
  actions: IslandActions;
  prefs: IslandPrefs;
  setFlag: (key: keyof IslandFlags, value?: boolean) => void;
  setNum: (key: keyof IslandNums, value: number) => void;
  setLook: (patch: Partial<IslandLook>) => void;
  mode: IslandMode;
  tab: number;
  goTab: (index: number) => void;
  openIsland: (tab?: number) => void;
  collapse: () => void;
  theme: IslandTheme;
  setTheme: (theme: IslandTheme) => void;
  track: TrackView;
  lyrics: LyricsState;
  hist: Telemetry;
  live: MutableRefObject<LiveData>;
  audio: MutableRefObject<AudioFx>;
  /** tweened accent colour (rgb), updated every frame while it moves */
  accent: MutableRefObject<RGB>;
  /** current stage scale (viewport fit) */
  scale: MutableRefObject<number>;
  /** smooth playback position in seconds */
  getTime: () => number;
  /** hold the displayed position while the user drags a scrubber (null releases) */
  scrubTo: (secs: number | null) => void;
  /** seek the host and anchor the local clock so the scrubber does not snap back */
  seekTo: (secs: number) => void;
  registerFrame: (cb: FrameCallback) => () => void;
  /** droplet while collapsed, toast while expanded */
  notify: (n: IslandNotif) => void;
  /** increments whenever `/` asks the Apps scene to focus its search box */
  searchTick: number;
  /** host stay-awake toggle (same call the Awake chip makes) */
  toggleAwake: () => Promise<void>;
  /** host do-not-disturb toggle */
  toggleDnd: () => Promise<void>;
  /** change master volume; shows the volume droplet unless the panel is open and the UI set it */
  setMasterVolume: (v: number, source: 'ui' | 'key' | 'wheel') => void;
  /** number of scenes in the dock (the terminal scene only exists when enabled in settings) */
  sceneCount: number;
  /** register an overlay (sheet, palette); Escape closes the topmost one before collapsing */
  pushLayer: (close: () => void) => () => void;
  openPalette: () => void;
  /** element sheets portal into so they cover the whole panel (strip and dock included) */
  overlayRoot: RefObject<HTMLDivElement | null>;
  /** host panel visibility (false while the window is hidden) */
  active: boolean;
}

export const IslandContext = createContext<IslandContextValue | null>(null);

export function useIsland(): IslandContextValue {
  const ctx = useContext(IslandContext);
  if (!ctx) throw new Error('useIsland must be used inside IslandShell');
  return ctx;
}
