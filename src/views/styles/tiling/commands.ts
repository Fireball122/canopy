import {
  disconnectWifi,
  getBluetoothState,
  getPowerMode,
  getWifiState,
  mediaCycleRepeat,
  mediaToggleShuffle,
  openLogFolder,
  reloadUi,
  setBluetoothEnabled,
  setWifiEnabled,
  toggleHotspot,
  togglePowerSaver,
} from '../../../services/hostBridge';
import { launchTarget } from './appModel';
import type { TilingActions, TilingData, TilingPrefs } from './context';
import { WORKSPACES, wsKey } from './layout';
import { ACCENT_KEYS, PAL, PALETTE_KEYS } from './palettes';
import { POWER_ITEMS } from './power';
import { clamp } from './util';

export type CmdKind = 'ws' | 'act' | 'set' | 'theme' | 'wall' | 'app' | 'pwr';

export interface CmdItem {
  kind: CmdKind;
  label: string;
  hint?: string;
  kw?: string;
  /** Colour swatch shown before the label. */
  sw?: string;
  hidden?: boolean;
  run: () => void;
}

export interface CmdEnv {
  data: TilingData;
  prefs: TilingPrefs;
  smooth: boolean;
  actions: TilingActions;
  /** Number of enabled workspaces (the terminal one only exists while its setting is on). */
  wsCount: number;
  zoomFocused: () => void;
  retract: () => void;
  openHelp: () => void;
  resetLayout: () => void;
  quip: () => string;
}

async function setSaver(want: boolean, a: TilingActions): Promise<void> {
  const mode = await getPowerMode();
  if (mode.is_power_saver !== want) await togglePowerSaver();
  a.toast(`power plan → ${want ? 'saver' : 'balanced'}`, '⚡');
}

export function buildCommands(env: CmdEnv): CmdItem[] {
  const { data, prefs, smooth, actions: a } = env;
  const L: CmdItem[] = [];
  for (const [i, w] of WORKSPACES.slice(0, env.wsCount).entries()) {
    L.push({
      kind: 'ws',
      label: `go to workspace ${i + 1} · ${w.name}`,
      hint: wsKey(i),
      kw: w.name,
      run: () => a.goWs(i),
    });
  }
  const vol = (d: number) => () => {
    const v = clamp(data.volume + d, 0, 100);
    a.setVolume(v);
    a.toast(`volume ${v}%`, '♪');
  };
  L.push(
    { kind: 'act', label: 'play / pause', hint: 'space', kw: 'toggle music', run: a.playPause },
    { kind: 'act', label: 'next track', hint: 'n', run: a.next },
    { kind: 'act', label: 'previous track', hint: 'p', run: a.prev },
    { kind: 'act', label: 'mute / unmute', hint: 'm', run: a.toggleMute },
    { kind: 'act', label: 'volume up', hint: '=', run: vol(10) },
    { kind: 'act', label: 'volume down', hint: '-', run: vol(-10) },
    { kind: 'act', label: 'zoom focused tile', hint: '⏎', run: env.zoomFocused },
    {
      kind: 'act',
      label: 'retract panel',
      hint: 'q · `',
      kw: 'quit close hide',
      run: () => window.setTimeout(env.retract, 50),
    },
    {
      kind: 'act',
      label: 'show keybindings',
      hint: '?',
      kw: 'help',
      run: () => window.setTimeout(env.openHelp, 60),
    },
    {
      kind: 'act',
      label: 'remind: new reminder…',
      hint: 'r',
      kw: 'reminder notification alarm calendar event',
      run: () => window.setTimeout(() => a.openRemind(), 60),
    },
    {
      kind: 'act',
      label: 'reset tile layout',
      hint: 'swaps',
      kw: 'undo swap default',
      run: env.resetLayout,
    },
    {
      kind: 'act',
      label: 'ask capi',
      hint: '🍄',
      kw: 'mascot quip',
      run: () => a.toast(env.quip(), '🍄'),
    },
  );

  const tog = (label: string, on: boolean, run: () => void, after?: string): CmdItem => ({
    kind: 'set',
    label: `toggle ${label}`,
    hint: on ? 'on → off' : 'off → on',
    kw: `setting ${after ?? ''}`,
    run: () => {
      run();
      a.toast(`${label} ${on ? 'off' : 'on'}`, '⚙');
    },
  });
  /** Host call that reports its own failure instead of leaving the palette silently idle. */
  const host = (what: string, fn: () => Promise<void>) => () => {
    fn().catch((err: unknown) => {
      console.warn(`[tiling] ${what} failed`, err);
      a.toast(`${what} failed`, '!');
    });
  };
  L.push(
    tog('do not disturb', data.dndActive, a.toggleDnd, 'dnd'),
    tog('keep awake', data.caffeineActive, a.toggleAwake, 'caffeine'),
    tog('smooth animations', smooth, () => a.setSmooth(!smooth)),
    tog('tile titlebars', prefs.titlebars, () => a.setPref('titlebars', !prefs.titlebars)),
    tog('crt scanlines', prefs.scan, () => a.setPref('scan', !prefs.scan)),
    {
      kind: 'set',
      label: 'toggle shuffle',
      hint: data.media.is_shuffle ? 'on → off' : 'off → on',
      run: host('shuffle', async () => {
        a.toast(`shuffle ${(await mediaToggleShuffle()) ? 'on' : 'off'}`, '⚙');
      }),
    },
    {
      kind: 'set',
      label: 'cycle repeat',
      hint: 'off · track · list',
      run: host('repeat', async () => {
        const mode = await mediaCycleRepeat();
        a.toast(`repeat ${['off', 'track', 'list'][mode] ?? mode}`, '⚙');
      }),
    },
    {
      kind: 'set',
      label: 'screen snip',
      hint: 'capture',
      kw: 'screenshot',
      run: a.snip,
    },
  );

  L.push(
    {
      kind: 'set',
      label: 'toggle wi-fi radio',
      hint: 'connect',
      kw: 'wifi wireless network',
      run: host('wi-fi', async () => {
        const next = !(await getWifiState()).enabled;
        const ok = await setWifiEnabled(next);
        a.toast(ok ? `wi-fi ${next ? 'on' : 'off'}` : 'could not change wi-fi', ok ? '⌁' : '!');
      }),
    },
    {
      kind: 'set',
      label: 'wi-fi: disconnect',
      hint: 'connect',
      kw: 'wifi network leave',
      run: host('wi-fi disconnect', async () => {
        const ok = await disconnectWifi();
        a.toast(ok ? 'wi-fi disconnected' : 'could not disconnect', ok ? '⌁' : '!');
      }),
    },
    {
      kind: 'set',
      label: 'toggle bluetooth radio',
      hint: 'connect',
      kw: 'bt wireless',
      run: host('bluetooth', async () => {
        const next = !(await getBluetoothState()).enabled;
        const ok = await setBluetoothEnabled(next);
        a.toast(
          ok ? `bluetooth ${next ? 'on' : 'off'}` : 'could not change bluetooth',
          ok ? 'ᛒ' : '!',
        );
      }),
    },
    {
      kind: 'set',
      label: 'toggle mobile hotspot',
      hint: 'connect',
      kw: 'tethering share internet',
      run: host('hotspot', async () => {
        const res = await toggleHotspot();
        a.toast(
          res.success ? `hotspot ${res.enabled ? 'on' : 'off'}` : 'could not toggle hotspot',
          res.success ? '⌁' : '!',
        );
      }),
    },
    {
      kind: 'set',
      label: data.micMuted ? 'microphone: unmute' : 'microphone: mute',
      hint: 'M',
      kw: 'mic input',
      run: a.toggleMicMute,
    },
    {
      kind: 'act',
      label: 'weather: refresh',
      hint: 'now',
      kw: 'forecast update',
      run: a.refreshWeather,
    },
    {
      kind: 'act',
      label: 'apps: rescan installed apps',
      hint: '↻',
      kw: 'refresh list',
      run: a.rescanApps,
    },
    {
      kind: 'act',
      label: 'apps: add executable…',
      hint: 'browse',
      kw: 'custom exe lnk browse',
      run: a.addCustomApp,
    },
    {
      kind: 'wall',
      label: 'wallpaper: choose folder…',
      hint: 'browse',
      kw: 'directory images',
      run: a.pickWallpaperFolder,
    },
    {
      kind: 'wall',
      label: 'wallpaper: rescan folder',
      hint: '↻',
      kw: 'refresh images',
      run: a.refreshWallpapers,
    },
    {
      kind: 'act',
      label: 'open log folder',
      hint: 'diagnostics',
      kw: 'logs debug',
      run: host('open log folder', openLogFolder),
    },
    {
      kind: 'act',
      label: 'reload canopy ui',
      hint: 'refresh',
      kw: 'restart webview',
      run: host('reload ui', reloadUi),
    },
  );
  for (const pct of [25, 50, 75, 100]) {
    L.push({
      kind: 'set',
      label: `brightness: ${pct}%`,
      hint: 'display',
      kw: 'monitor screen',
      run: () => {
        a.setBrightness(pct);
        a.toast(`brightness ${pct}%`, '☼');
      },
    });
  }
  for (const g of [0, 2, 4, 8, 12]) {
    L.push({
      kind: 'set',
      label: `gaps: ${g}px`,
      hint: 'layout',
      kw: 'gap spacing tiles',
      run: () => {
        a.setPref('gap', g);
        a.toast(`gaps → ${g}px`, '⚙');
      },
    });
  }
  for (const [n, r] of [
    ['sharp', 0],
    ['soft', 3],
    ['round', 8],
  ] as const) {
    L.push({
      kind: 'set',
      label: `corners: ${n}`,
      hint: `${r}px`,
      kw: 'radius',
      run: () => {
        a.setPref('radius', r);
        a.toast(`corners → ${n}`, '⚙');
      },
    });
  }
  for (const g of [30, 50, 80, 100]) {
    L.push({
      kind: 'set',
      label: `glass opacity: ${g}%`,
      hint: 'panel',
      kw: 'blur transparency',
      run: () => {
        a.setPref('glass', g);
        a.toast(`glass → ${g}%`, '⚙');
      },
    });
  }
  for (const p of ['saver', 'balanced'] as const) {
    L.push({
      kind: 'set',
      label: `power plan: ${p}`,
      hint: 'power',
      run: () => {
        void setSaver(p === 'saver', a);
      },
    });
  }
  for (const [u, n] of [
    ['celsius', 'celsius'],
    ['fahrenheit', 'fahrenheit'],
  ] as const) {
    L.push({
      kind: 'set',
      label: `units: ${n}`,
      hint: 'weather',
      kw: 'temperature',
      run: () => {
        a.setTempUnit(u);
        a.toast(`units → ${n}`, '⚙');
      },
    });
  }

  for (const k of PALETTE_KEYS) {
    L.push({
      kind: 'theme',
      label: `theme: ${k}`,
      hint: PAL[k].light ? 'light' : 'dark',
      sw: PAL[k].c[PAL[k].acc],
      kw: 'palette colorscheme',
      run: () => {
        a.setPref('palette', k);
        a.toast(`theme → ${k}`, '◐');
      },
    });
  }
  for (const k of ACCENT_KEYS) {
    L.push({
      kind: 'theme',
      label: `accent: ${k}`,
      hint: 'palette color',
      sw: PAL[prefs.palette].c[k],
      kw: 'color',
      run: () => {
        a.setPref('accent', k);
        a.toast(`accent → ${k}`, '◐');
      },
    });
  }
  L.push(
    {
      kind: 'theme',
      label: 'accent: from album art',
      hint: 'adaptive',
      kw: 'adaptive cover',
      sw: data.albumColors[0],
      run: () => {
        a.setPref('accent', 'album');
        a.toast('accent ← album art', '◐');
      },
    },
    {
      kind: 'theme',
      label: 'accent: from wallpaper',
      hint: 'adaptive',
      sw: data.wallColors[0],
      run: () => {
        a.setPref('accent', 'wall');
        a.toast('accent ← wallpaper', '◐');
      },
    },
    {
      kind: 'theme',
      label: 'accent: palette default',
      hint: 'reset',
      run: () => {
        a.setPref('accent', 'auto');
        a.toast('accent reset', '◐');
      },
    },
  );

  for (const w of data.wallpapers) {
    L.push({
      kind: 'wall',
      label: `wallpaper: ${w.name}`,
      hint: w.active ? 'active' : 'set',
      kw: 'background',
      run: () => a.setWallpaper(w),
    });
  }
  for (const app of data.installedApps) {
    L.push({
      kind: 'app',
      label: `launch ${app.name}`,
      hint: app.category.toLowerCase(),
      kw: `${app.description ?? ''} ${launchTarget(app)}`,
      run: () => a.launch(app),
    });
  }
  for (const app of data.installedApps) {
    L.push(
      {
        kind: 'app',
        label: `pin ${app.name} to quick launch`,
        hint: 'toggle',
        kw: 'dock favorite F1',
        run: () => a.togglePin(app),
      },
      {
        kind: 'app',
        label: `favorite ${app.name}`,
        hint: 'toggle',
        kw: 'heart star',
        run: () => a.toggleFavorite(app),
      },
    );
  }
  for (const s of data.media.sessions ?? []) {
    L.push({
      kind: 'act',
      label: `source: ${s.app_name}${s.title ? ` — ${s.title}` : ''}`,
      hint: s.is_current ? 'current' : 'switch',
      kw: 'media session music song',
      run: () => a.selectSession(s.id),
    });
  }
  for (const p of POWER_ITEMS) {
    L.push({
      kind: 'pwr',
      label: p.label,
      hint: p.delay ? `${p.delay}s` : 'now',
      kw: `power ${p.desc}`,
      run: () => window.setTimeout(() => a.requestPower(p.id), 80),
    });
  }
  L.push({
    kind: 'act',
    label: 'q',
    hint: ':q · retract',
    kw: 'quit wq',
    hidden: true,
    run: () => window.setTimeout(env.retract, 50),
  });
  return L;
}

/** Suggestions shown while the palette query is empty. */
export const PALETTE_PICKS = [
  'go to workspace 2',
  'play / pause',
  'theme: nord',
  'wallpaper: ',
  'launch ',
  'toggle do not disturb',
  'remind: new reminder',
  'accent: from album art',
  'gaps: 0px',
];
