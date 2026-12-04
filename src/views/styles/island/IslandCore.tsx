import {
  type MouseEvent,
  type MutableRefObject,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { usePanelOpen } from '../../../hooks/usePanelOpen';
import {
  getWifiState,
  setDropdownOpen,
  setHostConfig,
  toggleCaffeine,
  toggleDnd,
  triggerScreenSnip,
} from '../../../services/hostBridge';
import { useMotionEnabled } from '../motion';
import { useReminderHostSync } from './calendar';
import {
  type AudioFx,
  type FrameCallback,
  type IslandActions,
  IslandContext,
  type IslandContextValue,
  type IslandData,
  type IslandNotif,
  type LiveData,
  type TrackView,
} from './context';
import { Dock } from './Dock';
import { DropletBody } from './Droplet';
import { Palette } from './IslandPalette';
import { Icon } from './icons';
import {
  AURA,
  BASE_SCENE_COUNT,
  type CssVars,
  clamp,
  cssUrl,
  formatClock,
  generativeArt,
  type IslandMode,
  type IslandTheme,
  type RGB,
  resolveAccent,
  rgbToCss,
  SCENE_APPS,
  SCENE_CONNECT,
  SCENE_MEDIA,
  SCENE_TERMINAL,
  SCENE_WEATHER,
  SCENES,
  warn,
} from './model';
import { errText, reportFail } from './notices';
import { Pill } from './Pill';
import { useArtPalette } from './palette';
import { AppsScene } from './scenes/AppsScene';
import { ConnectScene } from './scenes/ConnectScene';
import { DashboardScene } from './scenes/DashboardScene';
import { MediaScene } from './scenes/MediaScene';
import { PerformanceScene } from './scenes/PerformanceScene';
import { PowerScene } from './scenes/PowerScene';
import { SettingsScene } from './scenes/SettingsScene';
import { TerminalScene } from './scenes/TerminalScene';
import { WallpaperScene } from './scenes/WallpaperScene';
import { WeatherScene } from './scenes/WeatherScene';
import { SPRING_VARS } from './springs';
import { fitScale, useHostOpen, usePageVisible, useTelemetry } from './useIslandHooks';
import { useIslandPrefs } from './useIslandPrefs';
import { useLyrics } from './useLyrics';

const THEME_CYCLE: IslandTheme[] = ['canopy', 'adaptive', 'light'];
const CAPI_SRC = '/logo.jpg';
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

interface IslandCoreProps {
  data: IslandData;
  actions: IslandActions;
  live: MutableRefObject<LiveData>;
}

function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (el as HTMLElement).isContentEditable === true
  );
}

/* Geometry of the collapsed shapes in stage px; mirrors --pill-h / --drop-w / --drop-h / `.island` top in island.css. */
const PILL_H = 40;
const DROP_W = 384;
const DROP_H = 74;
const ISLAND_TOP = 10;
/** The host keeps the full window region until the close morph has settled. */
const REGION_SHRINK_MS = 560;

/** Asks the native host to expand or collapse the panel window (the pill stays on screen when collapsed). */
function requestPanelOpen(open: boolean): void {
  setDropdownOpen(open).catch((err: unknown) => warn('could not change panel state', err));
}

/** Island shell: pill ⇄ droplet ⇄ full panel morph, scenes, dock, droplets and shortcuts. */
export const IslandCore = memo(function IslandCore({ data, actions, live }: IslandCoreProps) {
  const { settings, updateSettings } = useSettings();
  const panelOpen = usePanelOpen();
  const hostOpen = useHostOpen();
  const pageVisible = usePageVisible();
  const { prefs, setFlag, setNum, setLook } = useIslandPrefs();
  const stayPill = prefs.flags.stayPill;
  const active = panelOpen && pageVisible;
  // While the pill is resident the frame loop also drives the pill itself, at a reduced rate.
  const loopActive = (stayPill || panelOpen) && pageVisible;
  const resting = stayPill && hostOpen === false;
  const restRef = useRef(resting);
  restRef.current = resting;
  const hostOpenRef = useRef(hostOpen);
  hostOpenRef.current = hostOpen;
  const motion = useMotionEnabled(settings.animationsEnabled);
  const motionRef = useRef(motion);
  motionRef.current = motion;

  /* ───────── mode / tab ───────── */
  const [mode, setModeState] = useState<IslandMode>(
    stayPill || !prefs.flags.expandOnSummon ? 'pill' : 'full',
  );
  const modeRef = useRef<IslandMode>(mode);
  const [tab, setTab] = useState(0);
  const tabRef = useRef(0);
  tabRef.current = tab;
  const sceneCount = settings.showTerminalTab ? SCENES.length : BASE_SCENE_COUNT;
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [searchTick, setSearchTick] = useState(0);
  const islandRef = useRef<HTMLDivElement>(null);
  const fullRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const capiRef = useRef<HTMLDivElement>(null);
  const dropTimer = useRef(0);
  const hoverTimer = useRef(0);
  const leaveTimer = useRef(0);
  const toastTimer = useRef(0);
  const needLeave = useRef(false);
  const layers = useRef<Array<() => void>>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pushLayer = useCallback((close: () => void) => {
    layers.current.push(close);
    return () => {
      const at = layers.current.lastIndexOf(close);
      if (at >= 0) layers.current.splice(at, 1);
    };
  }, []);
  const lastNotif = useRef<IslandNotif | null>(null);
  const prefsRef = useRef(prefs);
  const dataRef = useRef(data);
  prefsRef.current = prefs;
  dataRef.current = data;

  /* ───────── theme + palette ───────── */
  const [systemLight, setSystemLight] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false,
  );
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!query) return;
    const onChange = () => setSystemLight(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  // The island theme is the app's own theme mode, so Settings, the palette and the `T` key agree.
  const theme: IslandTheme =
    settings.themeMode === 'adaptive'
      ? 'adaptive'
      : settings.themeMode === 'light' || (settings.themeMode === 'auto' && systemLight)
        ? 'light'
        : 'canopy';
  const setTheme = useCallback(
    (next: IslandTheme) => updateSettings({ themeMode: next }),
    [updateSettings],
  );

  const artwork = data.resolvedArtwork ?? data.media.artwork_url ?? null;
  const rawTitle = data.media.title?.trim() ?? '';
  const hasTrack = rawTitle !== '' && rawTitle !== 'No Media Playing';
  const title = hasTrack ? rawTitle : 'Nothing playing';
  const artist = data.media.artist?.trim() || (hasTrack ? 'Unknown artist' : '');
  const palette = useArtPalette(artwork, `${title}|${artist}`);
  const duration = data.effectiveDuration;
  const track = useMemo<TrackView>(
    () => ({
      title,
      artist,
      album: data.media.album?.trim() ?? '',
      duration,
      artwork,
      palette,
      source: data.media.source_app?.trim() || 'Media',
      hasTrack,
    }),
    [title, artist, data.media.album, data.media.source_app, duration, artwork, palette, hasTrack],
  );
  const lyrics = useLyrics(hasTrack ? rawTitle : '', data.media.artist ?? '', duration, active);
  const hist = useTelemetry(data.stats);
  useReminderHostSync();

  const canopyAccent = HEX_COLOR.test(settings.customAccentColor ?? '')
    ? (settings.customAccentColor ?? '').toLowerCase()
    : prefs.look.accent;
  const accentTarget = useMemo(
    () => resolveAccent(theme, canopyAccent, palette.accent),
    [theme, canopyAccent, palette.accent],
  );
  const accentTargetRef = useRef<RGB>(accentTarget);
  const accent = useRef<RGB>([...accentTarget]);
  accentTargetRef.current = accentTarget;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const aura =
      theme === 'adaptive' ? palette.colors : AURA[theme === 'light' ? 'light' : 'canopy'];
    root.style.setProperty('--ic1', aura[0]);
    root.style.setProperty('--ic2', aura[1]);
    root.style.setProperty('--ic3', aura[2]);
    root.style.setProperty('--a2', palette.colors[1]);
    root.style.setProperty(
      '--art',
      artwork ? cssUrl(artwork) : generativeArt(palette.colors, false),
    );
    root.style.setProperty(
      '--art-rich',
      artwork ? cssUrl(artwork) : generativeArt(palette.colors, true),
    );
  }, [theme, palette, artwork]);

  // Snap the accent when the frame loop is not running (panel hidden); the loop tweens otherwise.
  useEffect(() => {
    if (loopActive) return;
    accent.current = [...accentTarget];
    rootRef.current?.style.setProperty('--accent', rgbToCss(accentTarget));
  }, [loopActive, accentTarget]);

  /* ───────── fit-to-window scale ───────── */
  const scale = useRef(1);
  const [stageBox, setStageBox] = useState({ sc: 1, w: 850, h: 430 });
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const apply = () => {
      const next = fitScale(root.clientWidth, root.clientHeight);
      scale.current = next;
      const w = root.clientWidth / next;
      const h = root.clientHeight / next;
      setStageBox((prev) =>
        Math.abs(prev.sc - next) < 0.001 && Math.abs(prev.w - w) < 0.5 && Math.abs(prev.h - h) < 0.5
          ? prev
          : { sc: next, w, h },
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  /* ───────── playback clock + scrub ───────── */
  const scrub = useRef<number | null>(null);
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const getTime = useCallback((): number => {
    if (scrub.current !== null) return scrub.current;
    const l = live.current;
    const elapsed = l.playing ? Math.min((performance.now() - l.at) / 1000, 0.4) : 0;
    return Math.min(durationRef.current, l.pos + elapsed);
  }, [live]);
  const scrubTo = useCallback((secs: number | null) => {
    scrub.current = secs;
  }, []);
  const seekTo = useCallback(
    (secs: number) => {
      live.current.pos = secs;
      live.current.at = performance.now();
      actions.seek(secs);
    },
    [live, actions],
  );

  /* ───────── frame loop ───────── */
  const audio = useRef<AudioFx>({ fft: new Float32Array(40), kick: 0, t: 0 });
  const frameCbs = useRef(new Set<FrameCallback>());
  const sensitivity = useRef(settings.visualizerSensitivity || 1);
  sensitivity.current = settings.visualizerSensitivity || 1;
  const registerFrame = useCallback((cb: FrameCallback) => {
    frameCbs.current.add(cb);
    return () => {
      frameCbs.current.delete(cb);
    };
  }, []);

  useEffect(() => {
    if (!loopActive) return;
    let raf = 0;
    let last = performance.now();
    let skip = false;
    const tick = (ts: number) => {
      raf = requestAnimationFrame(tick);
      if (restRef.current) {
        skip = !skip;
        if (skip) return;
      }
      // Reduced motion: keep clocks and meters correct, but only a few frames a second.
      if (!motionRef.current && ts - last < 250) return;
      const dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      const fx = audio.current;
      const feed = live.current;
      const gain = sensitivity.current * 1.8;
      let bass = 0;
      for (let i = 0; i < fx.fft.length; i++) {
        const raw = feed.bands[i] ?? 0;
        if (i < 5) bass += raw / 5;
        const v = feed.playing ? clamp(raw * gain, 0, 1) : 0.035;
        fx.fft[i] +=
          (v - fx.fft[i]) * (v > fx.fft[i] ? 1 - Math.exp(-dt * 30) : 1 - Math.exp(-dt * 7));
      }
      fx.kick = feed.playing
        ? Math.max(fx.kick * Math.exp(-dt * 7), clamp((bass * gain - 0.3) * 2.2, 0, 1))
        : fx.kick * Math.exp(-dt * 7);
      if (feed.playing) fx.t += dt;

      const cur = accent.current;
      const tgt = accentTargetRef.current;
      const k = motionRef.current ? 1 - Math.exp(-dt * 5) : 1;
      let moved = false;
      for (let i = 0; i < 3; i++) {
        const d = tgt[i] - cur[i];
        if (Math.abs(d) > 0.2) {
          cur[i] += d * k;
          moved = true;
        } else cur[i] = tgt[i];
      }
      if (moved) rootRef.current?.style.setProperty('--accent', rgbToCss(cur));

      if (modeRef.current === 'full' && capiRef.current) {
        capiRef.current.style.transform = `scale(${(1 + fx.kick * 0.1).toFixed(3)}) rotate(${(
          Math.sin(fx.t * 3) * fx.kick * 4
        ).toFixed(2)}deg)`;
      }
      for (const cb of frameCbs.current) cb(dt, ts);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [loopActive, live]);

  /* ───────── notifications ───────── */
  const [drop, setDrop] = useState<{ n: IslandNotif; k: number } | null>(null);
  const [toast, setToast] = useState<{ n: IslandNotif; k: number } | null>(null);
  const [toastOn, setToastOn] = useState(false);
  const notifCount = useRef(0);

  const setMode = useCallback((next: IslandMode) => {
    if (modeRef.current === next) return;
    modeRef.current = next;
    setModeState(next);
    if (next === 'full') window.clearTimeout(dropTimer.current);
    else {
      setToastOn(false);
      setPaletteOpen(false);
      // Sheets and the palette belong to the open island; close them with it.
      for (const close of layers.current.splice(0).reverse()) close();
    }
  }, []);

  const goTab = useCallback(
    (index: number) => {
      const i = clamp(index, 0, sceneCount - 1);
      setTab(i);
      setVisited((prev) => (prev.has(i) ? prev : new Set(prev).add(i)));
    },
    [sceneCount],
  );

  // The terminal scene disappears when it is switched off while open.
  useEffect(() => {
    if (tab >= sceneCount) goTab(0);
  }, [tab, sceneCount, goTab]);

  const openIsland = useCallback(
    (to?: number) => {
      if (to !== undefined) goTab(to);
      setMode('full');
      window.clearTimeout(leaveTimer.current);
      if (prefsRef.current.flags.stayPill && hostOpenRef.current !== true) requestPanelOpen(true);
    },
    [goTab, setMode],
  );

  const openPalette = useCallback(() => {
    openIsland();
    setPaletteOpen(true);
  }, [openIsland]);

  const collapse = useCallback(() => {
    if (modeRef.current === 'full' || modeRef.current === 'drop') {
      needLeave.current = true;
      setMode('pill');
      if (prefsRef.current.flags.stayPill && hostOpenRef.current !== false) requestPanelOpen(false);
    }
  }, [setMode]);

  const notify = useCallback(
    (n: IslandNotif) => {
      if (dataRef.current.dndActive && n.type !== 'volume') return;
      const { droplets } = prefsRef.current.flags;
      if (!droplets && modeRef.current !== 'full' && n.type !== 'volume') return;
      lastNotif.current = n;
      notifCount.current += 1;
      const k = notifCount.current;
      const seconds = prefsRef.current.nums.drop;
      if (modeRef.current === 'full') {
        setToast({ n, k });
        setToastOn(true);
        window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setToastOn(false), seconds * 750);
        return;
      }
      setDrop((prev) =>
        n.type === 'volume' && prev?.n.type === 'volume' ? { n, k: prev.k } : { n, k },
      );
      setMode('drop');
      window.clearTimeout(dropTimer.current);
      dropTimer.current = window.setTimeout(() => {
        if (modeRef.current === 'drop' && !islandRef.current?.matches(':hover')) setMode('pill');
      }, seconds * 1000);
    },
    [setMode],
  );

  const volumeTarget = useRef(data.volume);
  volumeTarget.current = data.volume;
  const setMasterVolume = useCallback(
    (v: number, source: 'ui' | 'key' | 'wheel') => {
      const was = volumeTarget.current;
      const next = clamp(Math.round(v), 0, 100);
      volumeTarget.current = next;
      actions.setVolume(next);
      if (source === 'ui' && modeRef.current === 'full') return;
      if (next !== was || source === 'key') notify({ type: 'volume', v: next / 100 });
    },
    [actions, notify],
  );

  // Track changes surface as a "now playing" droplet (not on first load).
  const lastTitle = useRef<string | null>(null);
  useEffect(() => {
    const prev = lastTitle.current;
    lastTitle.current = hasTrack ? rawTitle : '';
    if (prev === null || !hasTrack || prev === rawTitle) return;
    notify({
      type: 'info',
      title: title,
      sub: [artist, track.album].filter(Boolean).join(' · '),
      tag: 'Now playing',
      color: palette.accent,
      icon: 'music',
      go: SCENE_MEDIA,
    });
  }, [hasTrack, rawTitle, title, artist, track.album, palette.accent, notify]);

  const peekIndex = useRef(0);
  const peek = useCallback(async () => {
    const d = dataRef.current;
    for (let attempt = 0; attempt < 4; attempt++) {
      const slot = peekIndex.current++ % 4;
      let n: IslandNotif | null = null;
      if (slot === 0 && hasTrack) {
        n = {
          type: 'info',
          title,
          sub: [artist, track.album].filter(Boolean).join(' · '),
          tag: 'Now playing',
          color: palette.accent,
          icon: 'music',
          go: SCENE_MEDIA,
        };
      } else if (slot === 1) {
        try {
          const wifi = await getWifiState();
          n = {
            type: 'info',
            title: wifi.connected ? 'Connected' : wifi.enabled ? 'Not connected' : 'Wi-Fi is off',
            sub: wifi.connected ? (wifi.ssid ?? 'Wi-Fi') : 'No active network',
            tag: 'Wi-Fi',
            color: '#6cb4d6',
            icon: 'wifi',
            go: SCENE_CONNECT,
          };
        } catch (err) {
          warn('wi-fi status unavailable', err);
        }
      } else if (slot === 2 && d.battery?.has_battery) {
        n = {
          type: 'info',
          title: `${Math.round(d.battery.percent)}% battery`,
          sub: d.battery.charging ? 'Charging' : 'On battery',
          tag: 'Power',
          color: '#e6b450',
          icon: 'zap',
        };
      } else if (slot === 3 && d.weather.isLive) {
        n = {
          type: 'info',
          title: `${Math.round(d.weather.temp)}${d.weather.unitSymbol} · ${d.weather.condition}`,
          sub: d.weather.locationName,
          tag: 'Weather',
          color: '#f4c870',
          icon: 'cloudsun',
          go: SCENE_WEATHER,
        };
      }
      if (n) {
        notify(n);
        return;
      }
    }
  }, [hasTrack, title, artist, track.album, palette.accent, notify]);

  /* ───────── host-backed quick toggles ───────── */
  const flipCaffeine = useCallback(async () => {
    try {
      const res = await toggleCaffeine();
      actions.setCaffeine(res.enabled);
      notify({
        type: 'info',
        title: 'Stay awake',
        sub: res.enabled ? 'Display will stay on' : 'Back to normal sleep',
        tag: res.enabled ? 'On' : 'Off',
        color: res.enabled ? 'var(--accent)' : '#6b7a6b',
        icon: 'coffee',
      });
    } catch (err) {
      warn('could not toggle stay-awake', err);
      reportFail(notify, "Couldn't toggle stay awake", errText(err), 'coffee');
    }
  }, [actions, notify]);

  const flipDnd = useCallback(async () => {
    try {
      const res = await toggleDnd();
      actions.setDnd(res.enabled);
      if (!res.enabled) {
        notify({
          type: 'info',
          title: 'Do not disturb',
          sub: 'Droplets on',
          tag: 'Off',
          color: '#6b7a6b',
          icon: 'moon',
        });
      }
    } catch (err) {
      warn('could not toggle do not disturb', err);
      reportFail(notify, "Couldn't toggle do not disturb", errText(err), 'moon');
    }
  }, [actions, notify]);

  const [snipping, setSnipping] = useState(false);
  const snip = useCallback(async () => {
    setSnipping(true);
    try {
      if (!(await triggerScreenSnip())) {
        reportFail(
          notify,
          'Screen snip unavailable',
          'The host did not start Snipping Tool',
          'scissors',
        );
      }
    } catch (err) {
      warn('screen snip failed', err);
      reportFail(notify, "Couldn't start screen snip", errText(err), 'scissors');
    }
    window.setTimeout(() => setSnipping(false), 1200);
  }, [notify]);

  /* ───────── pointer behaviour (hover open, leave, wheel) ───────── */
  const onPointerEnter = () => {
    window.clearTimeout(leaveTimer.current);
    if (modeRef.current === 'pill' && prefs.flags.hover && !needLeave.current) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = window.setTimeout(() => {
        if (modeRef.current === 'pill') openIsland();
      }, 130);
    }
    if (modeRef.current === 'drop') window.clearTimeout(dropTimer.current);
  };

  const onPointerLeave = () => {
    window.clearTimeout(hoverTimer.current);
    needLeave.current = false;
    if (modeRef.current === 'full' && prefs.flags.autoCollapse) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = window.setTimeout(collapse, 900);
    }
    if (modeRef.current === 'drop') {
      window.clearTimeout(dropTimer.current);
      dropTimer.current = window.setTimeout(() => {
        if (modeRef.current === 'drop') setMode('pill');
      }, 1100);
    }
  };

  const onIslandClick = () => {
    if (modeRef.current === 'pill') openIsland();
    else if (modeRef.current === 'drop')
      openIsland(lastNotif.current?.type === 'info' ? lastNotif.current.go : undefined);
  };

  const onRootClick = (e: MouseEvent<HTMLDivElement>) => {
    if (modeRef.current === 'full' && !islandRef.current?.contains(e.target as Node)) collapse();
  };

  useEffect(() => {
    const island = islandRef.current;
    if (!island) return;
    const onWheel = (e: WheelEvent) => {
      if (modeRef.current === 'full') return;
      e.preventDefault();
      setMasterVolume(volumeTarget.current - Math.sign(e.deltaY) * 3, 'wheel');
    };
    const onMove = (e: PointerEvent) => {
      if (needLeave.current && !island.contains(e.target as Node)) needLeave.current = false;
    };
    island.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onMove);
    return () => {
      island.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
    };
  }, [setMasterVolume]);

  useEffect(
    () => () => {
      window.clearTimeout(dropTimer.current);
      window.clearTimeout(hoverTimer.current);
      window.clearTimeout(leaveTimer.current);
      window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // Hidden full panel must not be focusable / readable.
  useEffect(() => {
    if (fullRef.current) fullRef.current.inert = mode !== 'full';
  }, [mode]);

  // The host opened or closed the window. With "Stay as pill" the closed state is the resident pill
  // and any host-driven open (hotkey, tray, top-edge hover) shows the full island.
  useEffect(() => {
    const open = stayPill ? hostOpen : panelOpen;
    if (open === null) return;
    if (open) {
      if (stayPill) setMode('full');
      return;
    }
    window.clearTimeout(dropTimer.current);
    window.clearTimeout(toastTimer.current);
    setToastOn(false);
    needLeave.current = false;
    setMode(stayPill || !prefs.flags.expandOnSummon ? 'pill' : 'full');
  }, [panelOpen, hostOpen, stayPill, prefs.flags.expandOnSummon, setMode]);

  // Tell the host whether the island keeps a pill on screen; reverts when the style is switched away.
  useEffect(() => {
    setHostConfig({ islandPill: stayPill }).catch((err: unknown) =>
      warn('could not sync pill preference', err),
    );
  }, [stayPill]);
  useEffect(
    () => () => {
      setHostConfig({ islandPill: false }).catch((err: unknown) =>
        warn('could not release pill preference', err),
      );
    },
    [],
  );

  // Region of the collapsed island (viewport px): the host clips the window to it while closed so
  // everything around the pill stays click-through. Grows at once, shrinks after the morph settled.
  const sentRegion = useRef({ key: '', w: 0 });
  useEffect(() => {
    if (!stayPill) return;
    const wide = mode === 'drop';
    const sc = stageBox.sc;
    const w = (wide ? DROP_W : prefs.nums.pillW) * sc;
    const h = (wide ? DROP_H : PILL_H) * sc;
    const region = { x: (stageBox.w * sc - w) / 2, y: ISLAND_TOP * sc, w, h };
    const key = `${region.x.toFixed(1)}|${region.y.toFixed(1)}|${w.toFixed(1)}|${h.toFixed(1)}`;
    if (key === sentRegion.current.key) return;
    const send = () => {
      sentRegion.current = { key, w };
      setHostConfig({ islandRegion: region }).catch((err: unknown) =>
        warn('could not sync pill region', err),
      );
    };
    if (w >= sentRegion.current.w) {
      send();
      return;
    }
    const timer = window.setTimeout(send, REGION_SHRINK_MS);
    return () => window.clearTimeout(timer);
  }, [stayPill, mode, prefs.nums.pillW, stageBox.sc, stageBox.w]);

  /* ───────── keyboard ───────── */
  const keyApi = useRef<{ toggle: () => void; cycleTheme: () => void } | null>(null);
  useLayoutEffect(() => {
    keyApi.current = {
      toggle: () => (modeRef.current === 'full' ? collapse() : openIsland()),
      cycleTheme: () => {
        const next = THEME_CYCLE[(THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length];
        setTheme(next);
        notify({
          type: 'info',
          title: `Theme · ${next[0].toUpperCase()}${next.slice(1)}`,
          sub:
            next === 'adaptive'
              ? 'Accent follows album art'
              : next === 'light'
                ? 'Paper-light glass'
                : 'Signature Canopy green',
          tag: 'Theme',
          color: 'var(--accent)',
          icon: 'palette',
        });
      },
    };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const typing = isTypingTarget(target);
      const k = e.key;
      const lower = k.toLowerCase();
      if (k === 'Escape') {
        // Sheets and the palette close before anything collapses.
        const top = layers.current[layers.current.length - 1];
        if (top) {
          e.preventDefault();
          e.stopPropagation();
          top();
          return;
        }
        if (typing) {
          (target as HTMLElement).blur();
          e.stopPropagation();
          return;
        }
        if (modeRef.current !== 'pill') {
          collapse();
          e.stopPropagation();
          e.preventDefault();
        }
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        (lower === 'k' || lower === 'p')
      ) {
        // Island's palette replaces the global Ctrl+P one.
        e.preventDefault();
        e.stopPropagation();
        openPalette();
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (target?.closest('[role="slider"]') && k.startsWith('Arrow')) return;
      const inSettings = Boolean(target?.closest('.set-app'));
      if (k === ' ') {
        if (inSettings) return;
        e.preventDefault();
        keyApi.current?.toggle();
      } else if (k >= '1' && k <= '9') {
        e.preventDefault();
        openIsland(Number(k) - 1);
      } else if (k === '0') {
        if (sceneCount > SCENE_TERMINAL) {
          e.preventDefault();
          openIsland(SCENE_TERMINAL);
        }
      } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
        e.preventDefault();
        if (modeRef.current === 'full') goTab(tabRef.current + (k === 'ArrowRight' ? 1 : -1));
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault();
        setMasterVolume(volumeTarget.current + (k === 'ArrowUp' ? 4 : -4), 'key');
      } else if (lower === 'n') {
        e.preventDefault();
        void peek();
      } else if (lower === 't') {
        e.preventDefault();
        keyApi.current?.cycleTheme();
      } else if (lower === 'k') {
        e.preventDefault();
        actions.playPause();
      } else if (k === ',') {
        e.preventDefault();
        actions.prev();
      } else if (k === '.') {
        e.preventDefault();
        actions.next();
      } else if (k === '/') {
        e.preventDefault();
        openIsland(SCENE_APPS);
        setSearchTick((n) => n + 1);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      // Space is the island toggle; stop it from also "clicking" the focused button.
      if (e.key === ' ' && !isTypingTarget(target) && !target?.closest('.set-app'))
        e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [actions, collapse, goTab, openIsland, openPalette, peek, sceneCount, setMasterVolume]);

  /* ───────── context ───────── */
  const ctx = useMemo<IslandContextValue>(
    () => ({
      data,
      actions,
      prefs,
      setFlag,
      setNum,
      setLook,
      mode,
      tab,
      goTab,
      openIsland,
      collapse,
      theme,
      setTheme,
      track,
      lyrics,
      hist,
      live,
      audio,
      accent,
      scale,
      getTime,
      scrubTo,
      seekTo,
      registerFrame,
      notify,
      searchTick,
      toggleAwake: flipCaffeine,
      toggleDnd: flipDnd,
      setMasterVolume,
      active,
      sceneCount,
      pushLayer,
      openPalette,
      overlayRoot: fullRef,
    }),
    [
      data,
      actions,
      prefs,
      setFlag,
      setNum,
      setLook,
      mode,
      tab,
      goTab,
      openIsland,
      collapse,
      theme,
      setTheme,
      track,
      lyrics,
      hist,
      live,
      getTime,
      scrubTo,
      seekTo,
      registerFrame,
      notify,
      searchTick,
      flipCaffeine,
      flipDnd,
      setMasterVolume,
      active,
      sceneCount,
      pushLayer,
      openPalette,
    ],
  );

  /* ───────── render ───────── */
  const rootStyle: CssVars = {
    ...SPRING_VARS,
    '--blur': `${prefs.nums.blur}px`,
    '--r-card': `${Math.round(prefs.nums.radius * 0.53)}px`,
    '--pill-w': `${prefs.nums.pillW}px`,
    '--full-w': `${stageBox.w}px`,
    '--full-h': `${stageBox.h}px`,
    '--spin': data.isMusicPlaying ? 'running' : 'paused',
    '--glass': theme === 'light' ? 'rgba(244,240,229,0.74)' : 'rgba(13,21,15,0.7)',
  };
  const stageStyle: CssVars = {
    '--sc': stageBox.sc,
    '--stage-w': `${stageBox.w}px`,
    '--stage-h': `${stageBox.h}px`,
  };
  const clock = formatClock(data.currentTime, settings.clockFormat, settings.showSeconds);
  const battery = data.battery;

  return (
    <IslandContext.Provider value={ctx}>
      <div
        ref={rootRef}
        className={`cs-island${motion ? '' : ' no-motion'}`}
        data-theme={theme === 'light' ? 'light' : 'dark'}
        data-dnd={String(data.dndActive)}
        data-labels={String(prefs.flags.labels)}
        data-rest={String(resting)}
        style={rootStyle}
        onClick={onRootClick}
      >
        <div className="stage" style={stageStyle}>
          <div
            ref={islandRef}
            className="island"
            data-mode={mode}
            tabIndex={-1}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onClick={onIslandClick}
          >
            <div className="aura">
              <i />
              <i />
              <i />
            </div>
            <div className="grain" />

            <Pill />

            <div className="drop-ui">
              {drop && <DropletBody key={drop.n.type === 'volume' ? 'vol' : drop.k} n={drop.n} />}
            </div>

            <div className="full-ui" ref={fullRef}>
              <header className="strip">
                <div className="st-left">
                  <div className="capi" ref={capiRef}>
                    <img src={CAPI_SRC} alt="Capi" draggable={false} />
                  </div>
                  <div className="st-title">
                    <b key={tab}>{SCENES[tab].name}</b>
                    <span>{data.stats.hostname || 'Canopy'}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="grab"
                  aria-label="Collapse to pill"
                  title="Collapse (Esc)"
                  onClick={collapse}
                />
                <div className="st-right">
                  <button
                    type="button"
                    className="tchip pal-open"
                    aria-label="Open command palette"
                    title="Command palette (Ctrl K)"
                    onClick={openPalette}
                  >
                    <Icon name="search" size={13} />
                    <kbd>Ctrl K</kbd>
                  </button>
                  <button
                    type="button"
                    className="tchip"
                    aria-pressed={data.caffeineActive}
                    onClick={() => void flipCaffeine()}
                  >
                    <Icon name="coffee" size={13} />
                    Awake
                  </button>
                  <button
                    type="button"
                    className="tchip"
                    aria-pressed={data.dndActive}
                    onClick={() => void flipDnd()}
                  >
                    <Icon name="moon" size={13} />
                    DND
                  </button>
                  <button
                    type="button"
                    className="tchip"
                    aria-pressed={snipping}
                    onClick={() => void snip()}
                  >
                    <Icon name="scissors" size={13} />
                    Snip
                  </button>
                  <div className="st-clock">
                    <b>{clock}</b>
                    <span>
                      <Icon
                        name={battery?.has_battery && !battery.charging ? 'battery' : 'zap'}
                        size={10}
                      />
                      {battery?.has_battery ? `${Math.round(battery.percent)}%` : 'AC'}
                    </span>
                  </div>
                </div>
              </header>

              <main className="scenes">
                {SCENES.slice(0, sceneCount).map((scene, i) => {
                  const style: CssVars = { '--dx': clamp((i - tab) * 34, -60, 60) };
                  return (
                    <section
                      key={scene.id}
                      className={`scene${i === tab ? ' on' : ''}`}
                      style={style}
                      aria-hidden={i !== tab}
                      {...(i !== tab ? ({ inert: '' } as object) : {})}
                    >
                      {visited.has(i) && renderScene(i, i === tab)}
                    </section>
                  );
                })}
              </main>

              <div className="dock-fade" />
              <Dock />
              <div className={`toast${toastOn ? ' on' : ''}`}>
                {toast && (
                  <DropletBody key={toast.n.type === 'volume' ? 'vol' : toast.k} n={toast.n} />
                )}
              </div>
              {paletteOpen && <Palette onClose={() => setPaletteOpen(false)} />}
            </div>
          </div>
        </div>
      </div>
    </IslandContext.Provider>
  );
});

function renderScene(index: number, isActive: boolean) {
  switch (index) {
    case 0:
      return <DashboardScene active={isActive} />;
    case 1:
      return <MediaScene active={isActive} />;
    case 2:
      return <PerformanceScene />;
    case 3:
      return <AppsScene active={isActive} />;
    case 4:
      return <WallpaperScene active={isActive} />;
    case 5:
      return <WeatherScene />;
    case 6:
      return <ConnectScene active={isActive} />;
    case 7:
      return <PowerScene />;
    case 9:
      return <TerminalScene active={isActive} />;
    default:
      return <SettingsScene />;
  }
}
