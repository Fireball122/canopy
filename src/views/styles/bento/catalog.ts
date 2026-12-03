import type { IconName } from './icons';
import type { BoardItem, ProfileMap, WidgetId, WidgetSize } from './types';

export interface WidgetDef {
  name: string;
  desc: string;
  icon: IconName;
  /** Accent hue for the card; `art` follows the current album cover. */
  hue: number | 'art';
  /** Footprint in cells of the 12x6 board for each size. */
  sizes: Record<WidgetSize, readonly [number, number]>;
}

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  media: {
    name: 'Now Playing',
    desc: 'SMTC media, synced lyrics, live visualizer',
    icon: 'music',
    hue: 'art',
    sizes: { S: [4, 2], M: [6, 3], L: [6, 6] },
  },
  mixer: {
    name: 'Volume Mixer',
    desc: 'Per-app volume with live sliders',
    icon: 'volume',
    hue: 172,
    sizes: { S: [2, 3], M: [3, 3], L: [4, 6] },
  },
  cpu: {
    name: 'CPU',
    desc: 'Usage, temperature & cores',
    icon: 'cpu',
    hue: 14,
    sizes: { S: [2, 2], M: [3, 2], L: [3, 3] },
  },
  gpu: {
    name: 'GPU',
    desc: 'Load, temperature & adapter',
    icon: 'monitor',
    hue: 200,
    sizes: { S: [2, 2], M: [3, 2], L: [3, 3] },
  },
  ram: {
    name: 'Memory',
    desc: 'Used / free of installed RAM',
    icon: 'ram',
    hue: 44,
    sizes: { S: [2, 2], M: [3, 2], L: [3, 3] },
  },
  gputemp: {
    name: 'GPU Temp',
    desc: 'GPU temperature (NVIDIA), session peak & load',
    icon: 'thermo',
    hue: 352,
    sizes: { S: [2, 2], M: [3, 2], L: [3, 3] },
  },
  fps: {
    name: 'FPS',
    desc: 'Real frame rate, 1% / 0.1% lows & frametime of the running game',
    icon: 'gamepad',
    hue: 350,
    sizes: { S: [3, 2], M: [4, 3], L: [6, 3] },
  },
  net: {
    name: 'Network',
    desc: 'Live down/up throughput',
    icon: 'globe',
    hue: 190,
    sizes: { S: [6, 1], M: [4, 2], L: [6, 3] },
  },
  calendar: {
    name: 'Calendar',
    desc: 'Month view with agenda',
    icon: 'calendar',
    hue: 150,
    sizes: { S: [3, 3], M: [4, 4], L: [6, 4] },
  },
  weather: {
    name: 'Weather',
    desc: 'Conditions, hourly & 5-day',
    icon: 'cloudsun',
    hue: 42,
    sizes: { S: [3, 2], M: [4, 3], L: [6, 3] },
  },
  toggles: {
    name: 'Quick Toggles',
    desc: 'Awake, DND, Snip, Wi-Fi & more',
    icon: 'bolt',
    hue: 28,
    sizes: { S: [3, 2], M: [4, 2], L: [4, 3] },
  },
  launch: {
    name: 'Quick Launch',
    desc: 'Pinned apps dock',
    icon: 'terminal',
    hue: 88,
    sizes: { S: [6, 1], M: [4, 2], L: [6, 3] },
  },
  todo: {
    name: 'Tasks',
    desc: 'Checklist with quick add',
    icon: 'check',
    hue: 130,
    sizes: { S: [3, 3], M: [4, 3], L: [4, 4] },
  },
  clip: {
    name: 'Clipboard',
    desc: 'History with one-click copy',
    icon: 'clipboard',
    hue: 18,
    sizes: { S: [3, 3], M: [5, 3], L: [6, 3] },
  },
  timer: {
    name: 'Focus Timer',
    desc: 'Pomodoro with session tracking',
    icon: 'timer',
    hue: 8,
    sizes: { S: [3, 2], M: [3, 3], L: [4, 3] },
  },
  clock: {
    name: 'World Clock',
    desc: 'Local time + 4 zones with day/night',
    icon: 'clock',
    hue: 60,
    sizes: { S: [3, 2], M: [4, 2], L: [6, 2] },
  },
  discord: {
    name: 'Discord',
    desc: 'Call status, mute & volume',
    icon: 'headphones',
    hue: 235,
    sizes: { S: [3, 2], M: [3, 3], L: [4, 3] },
  },
};

export const BUILTIN_PROFILES: ProfileMap = {
  Work: [
    { id: 'media', s: 'M' },
    { id: 'calendar', s: 'S' },
    { id: 'todo', s: 'S' },
    { id: 'weather', s: 'S' },
    { id: 'toggles', s: 'S' },
    { id: 'timer', s: 'S' },
    { id: 'clock', s: 'S' },
    { id: 'launch', s: 'S' },
    { id: 'net', s: 'S' },
  ],
  Gaming: [
    { id: 'fps', s: 'L' },
    { id: 'gputemp', s: 'L' },
    { id: 'discord', s: 'M' },
    { id: 'cpu', s: 'M' },
    { id: 'gpu', s: 'M' },
    { id: 'ram', s: 'M' },
    { id: 'net', s: 'S' },
    { id: 'toggles', s: 'S' },
    { id: 'launch', s: 'S' },
  ],
  Chill: [
    { id: 'media', s: 'L' },
    { id: 'weather', s: 'M' },
    { id: 'mixer', s: 'S' },
    { id: 'clock', s: 'S' },
    { id: 'timer', s: 'S' },
    { id: 'launch', s: 'S' },
  ],
};

export const PROFILE_HUE: Record<string, number> = { Work: 112, Gaming: 350, Chill: 200 };

export const PROFILE_BLURB: Record<string, string> = {
  Work: ' · tasks & calendar',
  Gaming: ' · FPS / CPU / GPU / Discord',
  Chill: ' · media & weather',
};

export function defaultProfiles(): ProfileMap {
  const out: ProfileMap = {};
  for (const [name, items] of Object.entries(BUILTIN_PROFILES)) {
    out[name] = items.map((item) => ({ ...item }));
  }
  return out;
}

export function isBuiltinProfile(name: string): boolean {
  return Object.hasOwn(BUILTIN_PROFILES, name);
}

export const COLS = 12;
export const ROWS = 6;
export const GAP = 8;

export const sizeOf = (item: BoardItem): readonly [number, number] =>
  WIDGETS[item.id].sizes[item.s];

export interface CellPos {
  x: number;
  y: number;
}

export interface Packed {
  pos: Partial<Record<WidgetId, CellPos>>;
  rows: number;
}

/** First-fit packing in list order on the 12-column grid. */
export function pack(list: readonly BoardItem[]): Packed {
  const occupied: boolean[][] = [];
  const pos: Partial<Record<WidgetId, CellPos>> = {};
  let rows = 0;
  const free = (x: number, y: number, w: number, h: number): boolean => {
    for (let j = y; j < y + h; j++) {
      const row = occupied[j];
      if (!row) continue;
      for (let i = x; i < x + w; i++) {
        if (row[i]) return false;
      }
    }
    return true;
  };
  for (const item of list) {
    const [w, h] = sizeOf(item);
    let placed = false;
    for (let y = 0; !placed; y++) {
      for (let x = 0; x <= COLS - w; x++) {
        if (!free(x, y, w, h)) continue;
        for (let j = y; j < y + h; j++) {
          occupied[j] = occupied[j] ?? [];
          for (let i = x; i < x + w; i++) occupied[j][i] = true;
        }
        pos[item.id] = { x, y };
        rows = Math.max(rows, y + h);
        placed = true;
        break;
      }
    }
  }
  return { pos, rows };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectOf(p: CellPos, size: readonly [number, number], cw: number, ch: number): Rect {
  return {
    x: p.x * (cw + GAP),
    y: p.y * (ch + GAP),
    w: size[0] * cw + (size[0] - 1) * GAP,
    h: size[1] * ch + (size[1] - 1) * GAP,
  };
}
