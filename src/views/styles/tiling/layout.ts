import { CANOPY_VERSION } from '../../../services/hostBridge';

export interface PaneDef {
  id: string;
  title: string;
  meta: string;
  /** Minimum [width, height] in px the tile needs; swaps that would break it are refused. */
  min: [number, number];
  /** Body scrolls instead of clipping. */
  scroll?: boolean;
  /** Body hosts a regular (non-tiling) React page and needs no padding. */
  native?: boolean;
  /** Compact strip: no titlebar, tight padding. */
  bare?: boolean;
}

export interface WsDef {
  key: string;
  name: string;
  cols: string;
  rows: string;
  areas: string[];
  panes: PaneDef[];
}

export const WORKSPACES: WsDef[] = [
  {
    key: 'dash',
    name: 'dashboard',
    cols: '190px 1fr 250px',
    rows: '1fr 1fr 92px',
    areas: ['clock cal media', 'weather cal media', 'capi dock vol'],
    panes: [
      { id: 'clock', title: 'clock', meta: '', min: [170, 100] },
      { id: 'weather', title: 'weather', meta: 'open-meteo', min: [170, 100] },
      { id: 'cal', title: 'calendar', meta: '', min: [270, 205] },
      { id: 'media', title: 'now playing', meta: '', min: [225, 215] },
      { id: 'capi', title: 'capi', meta: 'toggles', min: [185, 64] },
      { id: 'dock', title: 'quick launch', meta: 'F1–F5', min: [300, 60] },
      { id: 'vol', title: 'volume', meta: 'wasapi', min: [210, 56] },
    ],
  },
  {
    key: 'media',
    name: 'media',
    cols: '250px 1fr 1fr',
    rows: '1fr 1fr',
    areas: ['np vis vis', 'np lyrics mixer'],
    panes: [
      { id: 'np', title: 'now playing', meta: 'smtc', min: [230, 300] },
      { id: 'vis', title: 'spectrum', meta: '40 bands · fft', min: [300, 110] },
      { id: 'lyrics', title: 'lyrics', meta: '', min: [240, 120] },
      { id: 'mixer', title: 'mixer', meta: 'per-app', min: [270, 150] },
    ],
  },
  {
    key: 'perf',
    name: 'performance',
    cols: '1.05fr 1fr 1.1fr',
    rows: '1fr 1fr .78fr',
    areas: ['cpu mem procs', 'cpu gpu procs', 'net net disk'],
    panes: [
      { id: 'cpu', title: 'cpu', meta: '', min: [200, 190] },
      { id: 'mem', title: 'memory', meta: '', min: [150, 100] },
      { id: 'gpu', title: 'gpu', meta: '', min: [150, 100] },
      { id: 'procs', title: 'processes', meta: 'sort: cpu', min: [200, 140], scroll: true },
      { id: 'net', title: 'network', meta: '', min: [300, 100] },
      { id: 'disk', title: 'disks', meta: 'usage', min: [230, 90] },
    ],
  },
  {
    key: 'apps',
    name: 'apps',
    cols: '1fr 205px',
    rows: 'auto 1fr',
    areas: ['search search', 'list side'],
    panes: [
      { id: 'search', title: 'search', meta: 'filter', min: [0, 0], bare: true },
      { id: 'list', title: 'all apps', meta: 'enter = launch', min: [0, 0], scroll: true },
      { id: 'side', title: 'session', meta: 'live', min: [0, 0], scroll: true },
    ],
  },
  {
    key: 'wall',
    name: 'wallpaper',
    cols: '1fr 270px',
    rows: '1fr 128px',
    areas: ['grid preview', 'grid pal'],
    panes: [
      { id: 'grid', title: 'wallpapers', meta: '', min: [0, 0], scroll: true },
      { id: 'preview', title: 'preview', meta: 'live', min: [0, 0] },
      { id: 'pal', title: 'extracted palette', meta: 'k-means', min: [0, 0] },
    ],
  },
  {
    key: 'wx',
    name: 'weather',
    cols: '230px 1fr 210px',
    rows: '1.2fr 1fr',
    areas: ['now fc det', 'now hr det'],
    panes: [
      { id: 'now', title: 'now', meta: 'open-meteo', min: [0, 0] },
      { id: 'fc', title: 'forecast', meta: 'hi / lo', min: [0, 0] },
      { id: 'hr', title: 'hourly', meta: 'next hours', min: [0, 0] },
      { id: 'det', title: 'details', meta: 'conditions', min: [0, 0] },
    ],
  },
  {
    key: 'conn',
    name: 'connect',
    cols: '1.1fr 1fr',
    rows: '1fr 1fr',
    areas: ['wifi bt', 'wifi info'],
    panes: [
      { id: 'wifi', title: 'wi-fi', meta: '', min: [0, 0], scroll: true },
      { id: 'bt', title: 'bluetooth', meta: '', min: [0, 0], scroll: true },
      { id: 'info', title: 'interface', meta: '', min: [0, 0], scroll: true },
    ],
  },
  {
    key: 'pwr',
    name: 'power',
    cols: '1.3fr 1fr',
    rows: '1fr 1fr',
    areas: ['act sess', 'act plan'],
    panes: [
      { id: 'act', title: 'actions', meta: '⏎ to run', min: [0, 0] },
      { id: 'sess', title: 'session', meta: 'whoami', min: [0, 0] },
      { id: 'plan', title: 'power plan', meta: 'profile', min: [0, 0] },
    ],
  },
  {
    key: 'set',
    name: 'settings',
    cols: '1fr 260px',
    rows: '1fr',
    areas: ['gen side'],
    panes: [
      { id: 'gen', title: 'preferences', meta: `v${CANOPY_VERSION}`, min: [0, 0], native: true },
      { id: 'side', title: 'rice', meta: '', min: [0, 0], scroll: true },
    ],
  },
];

export const SETTINGS_WS = WORKSPACES.length - 1;
export const APPS_WS = WORKSPACES.findIndex((w) => w.key === 'apps');
