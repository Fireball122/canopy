import type React from 'react';
import {
  type FocusEvent,
  type MutableRefObject,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSettings } from '../../context/SettingsContext';
import { usePanelOpen } from '../../hooks/usePanelOpen';
import {
  executePowerAction,
  getInstalledApps,
  getWallpapers,
  type InstalledAppItem,
  launchApp,
  pickExecutable,
  pickWallpaperFolder,
  setDesktopWallpaper,
  setDropdownOpen,
  setMonitorWallpaper,
  setWallpaperDirectory,
  toggleCaffeine,
  toggleDnd,
  triggerScreenSnip,
  type WallpaperEntry,
} from '../../services/hostBridge';
import { getSpectrum } from '../../services/spectrum';
import { useMotionEnabled } from './motion';
import { customAppItems, dockApps, placeInDock, runningIds } from './tiling/appModel';
import { StatusBar, TopBar } from './tiling/Chrome';
import { buildCommands, type CmdItem } from './tiling/commands';
import {
  ActionsCtx,
  DataCtx,
  LiveCtx,
  MetaCtx,
  PlayCtx,
  type PlayState,
  type PowerId,
  TickCtx,
  type TilingActions,
  type TilingData,
  type TilingMeta,
  type TilingPrefs,
  useNowDate,
  useTickStore,
  type WallFilter,
} from './tiling/context';
import { useImageColors } from './tiling/imageColors';
import { paneLabels } from './tiling/labels';
import { APPS_WS, WORKSPACES } from './tiling/layout';
import {
  Help,
  Palette,
  PowerModal,
  RemindOverlay,
  type ToastItem,
  Toasts,
} from './tiling/Overlays';
import {
  ACCENT_KEYS,
  canvasColors,
  PAL,
  PALETTE_KEYS,
  resolveTheme,
  themeVars,
} from './tiling/palettes';
import { QUIPS } from './tiling/panes/Settings';
import { POWER_ITEMS, type PowerItem } from './tiling/power';
import { DEFAULT_PREFS, isRecentIds, isRecord, sanitizePrefs } from './tiling/prefs';
import { isoDate, type RemindDraft, relDay } from './tiling/remind';
import { Spectrum } from './tiling/spectrum';
import { loadStored, saveStored } from './tiling/storage';
import { createHistory, pushHistory } from './tiling/telemetry';
import { createTickStore } from './tiling/tickStore';
import { cssVars } from './tiling/ui';
import { useLyrics } from './tiling/useLyrics';
import { useTilingEngine } from './tiling/useTilingEngine';
import { clamp } from './tiling/util';
import { Workspace } from './tiling/Workspace';
import { useReminders } from './useReminders';
import './tiling/tiling.css';
import type { StyleShellProps } from './types';
import { systemPrefersLight, useAppThemeMode } from './useAppThemeMode';
import { useThemeLightnessLock } from './useThemeLightnessLock';

type CoreProps = Pick<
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
  | 'effectiveDuration'
> & { propsRef: MutableRefObject<StyleShellProps> };

const EMPTY_AREAS: Record<string, string> = {};
const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'url',
  'password',
  'number',
  'tel',
  'time',
  'date',
  'datetime-local',
]);

function isTextEntry(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(t.type);
  return t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable;
}

/** Inside the hosted Settings page, controls that own Enter/Space/arrow keys keep them. */
function ownsKey(e: KeyboardEvent): boolean {
  const t = e.target;
  if (!(t instanceof HTMLElement) || !t.closest('[data-tl-native]')) return false;
  const interactive =
    t instanceof HTMLButtonElement ||
    t instanceof HTMLAnchorElement ||
    (t instanceof HTMLInputElement && t.type === 'range') ||
    t.getAttribute('role') === 'button' ||
    t.getAttribute('role') === 'tab';
  return (
    interactive && [' ', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
  );
}

interface PowerState {
  item: PowerItem;
  left: number;
  total: number;
}

const TilingCore = memo(function TilingCore(p: CoreProps) {
  const { propsRef } = p;
  const { settings, updateSettings } = useSettings();
  const panelOpen = usePanelOpen();
  const tick = useTickStore();

  /* ── latest-value refs so long-lived callbacks never go stale ── */
  const panelOpenRef = useRef(panelOpen);
  const sensitivityRef = useRef(settings.visualizerSensitivity || 1);

  /* ── persisted shell preferences ── */
  const [prefs, setPrefs] = useState<TilingPrefs>(() =>
    sanitizePrefs(loadStored('prefs', {}, isRecord)),
  );
  useEffect(() => saveStored('prefs', prefs), [prefs]);
  const [recent, setRecent] = useState<string[]>(() => loadStored('recent', [], isRecentIds));
  useEffect(() => saveStored('recent', recent), [recent]);

  /* ── live data derived inside the shell ── */
  const [wallpapers, setWallpapers] = useState<WallpaperEntry[]>([]);
  const refreshWallpapers = useCallback(() => {
    getWallpapers()
      .then(setWallpapers)
      .catch((err: unknown) => console.warn('[tiling] could not load wallpapers', err));
  }, []);
  useEffect(refreshWallpapers, [refreshWallpapers]);

  /* ── apps: the host list (optionally re-scanned) plus the ones added with "browse…" ── */
  const [scanned, setScanned] = useState<InstalledAppItem[] | null>(null);
  const baseApps = scanned ?? p.installedApps;
  const installedApps = useMemo(
    () => [...baseApps, ...customAppItems(settings.customApps, baseApps)],
    [baseApps, settings.customApps],
  );
  const [wall, setWallState] = useState<WallFilter>({ query: '', favOnly: false, monitor: null });
  const activeWall = wallpapers.find((w) => w.active)?.data_url;
  const wallColors = useImageColors(activeWall);
  const albumColors = useImageColors(p.resolvedArtwork);
  const { lines: lyrics, status: lyricsStatus } = useLyrics(
    p.media.title,
    p.media.artist,
    p.effectiveDuration,
  );

  /* ── theme ── */
  const theme = useMemo(
    () =>
      resolveTheme(prefs.palette, prefs.accent, {
        album: albumColors,
        wall: wallColors,
        custom: prefs.custom,
      }),
    [prefs.palette, prefs.accent, prefs.custom, albumColors, wallColors],
  );
  const { accent, adaptive } = theme;
  const colors = useMemo(() => canvasColors(theme.pal, accent), [theme.pal, accent]);
  const colorsRef = useRef(colors);
  const smooth = settings.animationsEnabled;
  const rootStyle = useMemo(
    () =>
      cssVars({
        ...themeVars(theme.pal, accent),
        '--gap': `${prefs.gap}px`,
        '--radius': `${prefs.radius}px`,
        '--glass': prefs.glass,
      }),
    [theme.pal, accent, prefs.gap, prefs.radius, prefs.glass],
  );

  /* ── telemetry history + spectrum smoothing ── */
  const hist = useMemo(createHistory, []);
  const spectrum = useMemo(() => new Spectrum(), []);
  useEffect(() => pushHistory(hist, p.stats), [hist, p.stats]);
  const live = useMemo(
    () => ({
      getBands: getSpectrum,
      spectrum,
      hist,
      panelOpen: panelOpenRef,
      colors: colorsRef,
      sensitivity: sensitivityRef,
    }),
    [spectrum, hist],
  );

  /* ── status message + toasts ── */
  const [msgState, setMsgState] = useState<{
    text: string;
    kind: 'info' | 'ok' | 'warn';
    seq: number;
  }>({
    text: 'welcome back — press ? for keys, : for the palette',
    kind: 'info',
    seq: 0,
  });
  const msg = useCallback(
    (text: string, kind: 'info' | 'ok' | 'warn' = 'info') =>
      setMsgState((m) => ({ text, kind, seq: m.seq + 1 })),
    [],
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastId = useRef(0);
  const timers = useRef(new Set<number>());
  const toast = useCallback(
    (text: string, icon = '✓') => {
      const id = ++toastId.current;
      setToasts((t) => [...t, { id, text, icon }].slice(-3));
      const tm = window.setTimeout(() => {
        setToasts((t) => t.filter((x) => x.id !== id));
        timers.current.delete(tm);
      }, 2600);
      timers.current.add(tm);
      msg(text, 'ok');
    },
    [msg],
  );
  useEffect(() => {
    const set = timers.current;
    const quip = window.setTimeout(() => msg(QUIPS[0]), 9000);
    return () => {
      window.clearTimeout(quip);
      for (const t of set) window.clearTimeout(t);
    };
  }, [msg]);

  /* ── tiling engine (workspaces, focus, swap, zoom, ring) ── */
  const contentRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const motion = useMotionEnabled(smooth);
  const wsCount = WORKSPACES.filter((w) => !w.gate || settings[w.gate]).length;
  const engine = useTilingEngine({
    contentRef,
    ringRef,
    msg,
    layoutKey: `${prefs.gap}-${prefs.radius}-${prefs.titlebars}`,
    animate: motion,
    wsCount,
  });

  /* ── overlays ── */
  const [palette, setPalette] = useState<{ prefill: string; items: CmdItem[]; key: number } | null>(
    null,
  );
  const [help, setHelp] = useState(false);
  /** Add-reminder overlay: holds the date the form opens on. */
  const [remind, setRemind] = useState<string | null>(null);
  const { add: addReminderRaw } = useReminders();
  const labelDate = useNowDate(60_000);
  const remindToast = useCallback(
    (d: RemindDraft) => toast(`reminder set · ${relDay(d.date, labelDate)} ${d.time}`, '⏰'),
    [toast, labelDate],
  );
  const addReminder = useCallback(
    (d: RemindDraft) => {
      addReminderRaw(d.date, d.text, d.time);
      remindToast(d);
    },
    [addReminderRaw, remindToast],
  );
  const [power, setPower] = useState<PowerState | null>(null);
  const [insert, setInsert] = useState(false);
  const [appQuery, setAppQuery] = useState('');
  const paletteKey = useRef(0);

  /* ── data / meta / play contexts ── */
  const data = useMemo<TilingData>(
    () => ({
      stats: p.stats,
      media: p.media,
      resolvedArtwork: p.resolvedArtwork,
      isMusicPlaying: p.isMusicPlaying,
      volume: p.volume,
      micVolume: p.micVolume,
      caffeineActive: p.caffeineActive,
      dndActive: p.dndActive,
      battery: p.battery,
      weather: p.weather,
      installedApps,
      micMuted: p.micMuted,
      brightness: p.brightness,
      weatherLoading: p.weatherLoading,
      albumColors,
      wallpapers,
      wallColors,
      tempUnit: settings.temperatureUnit,
      lyrics,
      lyricsStatus,
    }),
    [
      p.stats,
      p.media,
      p.resolvedArtwork,
      p.isMusicPlaying,
      p.volume,
      p.micVolume,
      p.caffeineActive,
      p.dndActive,
      p.battery,
      p.weather,
      installedApps,
      p.micMuted,
      p.brightness,
      p.weatherLoading,
      albumColors,
      wallpapers,
      wallColors,
      settings.temperatureUnit,
      lyrics,
      lyricsStatus,
    ],
  );
  const pinnedIds = settings.pinnedApps;
  const favoriteIds = settings.favoriteApps;
  const meta = useMemo<TilingMeta>(
    () => ({
      prefs,
      colors,
      accent,
      adaptive,
      smooth,
      recent,
      pinnedIds,
      favoriteIds,
      wall,
      appQuery,
    }),
    [prefs, colors, accent, adaptive, smooth, recent, pinnedIds, favoriteIds, wall, appQuery],
  );
  const play = useMemo<PlayState>(() => ({ duration: p.effectiveDuration }), [p.effectiveDuration]);

  /* latest snapshot for callbacks created once */
  const latest = useRef({
    data,
    prefs,
    smooth,
    palette,
    help,
    remind,
    power,
    engine,
    pinnedIds,
    favorites: favoriteIds,
    customApps: settings.customApps,
    wallDir: settings.wallpaperDirectory,
    wsCount,
  });
  const mutedVolume = useRef(0);
  const updateSettingsRef = useRef(updateSettings);
  const actionsRef = useRef<TilingActions | null>(null);

  const retract = useCallback(() => {
    msg('retract panel');
    void setDropdownOpen(false);
  }, [msg]);

  const openPalette = useCallback(
    (prefill = '') => {
      const L = latest.current;
      const current = actionsRef.current;
      if (!current || (L.palette && !prefill)) return;
      const items = buildCommands({
        data: L.data,
        prefs: L.prefs,
        smooth: L.smooth,
        actions: current,
        wsCount: L.wsCount,
        zoomFocused: () => L.engine.zoomPane(true),
        retract,
        openHelp: () => setHelp(true),
        resetLayout: () => L.engine.resetLayout(),
        quip: () => QUIPS[Math.floor(Math.random() * QUIPS.length)],
      });
      paletteKey.current += 1;
      setPalette({ prefill, items, key: paletteKey.current });
    },
    [retract],
  );

  const actions = useMemo<TilingActions>(() => {
    const P = () => propsRef.current;
    const L = () => latest.current;
    const a: TilingActions = {
      setPref: (key, value) => setPrefs((s) => ({ ...s, [key]: value })),
      toast,
      msg,
      launch: (app) => {
        const target = app.path || app.name;
        void launchApp(target).then((ok) => {
          if (ok) toast(`launched ${app.name}`, '▶');
          else toast(`could not launch ${app.name}`, '!');
        });
        setRecent((r) => [app.id, ...r.filter((x) => x !== app.id)].slice(0, 5));
        const tile = document.querySelector<HTMLElement>(
          `.cs-tiling .tile[data-app="${CSS.escape(app.id)}"]`,
        );
        if (tile) {
          tile.classList.remove('flash');
          void tile.offsetWidth;
          tile.classList.add('flash');
        }
      },
      playPause: () => {
        const playing = L().data.isMusicPlaying;
        P().onPlayPause();
        msg(playing ? '❚❚ paused' : '▶ playing', 'ok');
      },
      next: () => P().onNext(),
      prev: () => {
        if (tick.get().position > 4) P().onSeek(0);
        else P().onPrev();
      },
      seek: (secs) => P().onSeek(Math.max(0, secs)),
      setVolume: (v) => P().onVolumeChange(clamp(Math.round(v), 0, 100)),
      toggleMute: () => {
        const v = L().data.volume;
        if (v > 0) {
          mutedVolume.current = v;
          P().onVolumeChange(0);
          toast('muted', '♪');
        } else {
          P().onVolumeChange(mutedVolume.current || 50);
          toast('unmuted', '♪');
        }
      },
      setMic: (v) => P().onMicLevelChange(clamp(Math.round(v), 0, 100)),
      toggleMicMute: () => {
        const was = L().data.micMuted;
        P().onMicMuteToggle();
        toast(`microphone ${was ? 'unmuted' : 'muted'}`, '●');
      },
      setBrightness: (v) => P().onBrightnessChange(clamp(Math.round(v), 0, 100)),
      toggleDnd: () => {
        void toggleDnd()
          .then((r) => {
            P().setDndActive(r.enabled);
            toast(`do not disturb ${r.enabled ? 'on' : 'off'}`, '☾');
          })
          .catch((err: unknown) => {
            console.warn('[tiling] toggle dnd failed', err);
            P().setDndActive(!L().data.dndActive);
          });
      },
      toggleAwake: () => {
        void toggleCaffeine()
          .then((r) => {
            P().setCaffeineActive(r.enabled);
            toast(`keep awake ${r.enabled ? 'on' : 'off'}`, '◉');
          })
          .catch((err: unknown) => console.warn('[tiling] toggle caffeine failed', err));
      },
      snip: () => {
        msg('screen snip…');
        void triggerScreenSnip().catch((err: unknown) => console.warn('[tiling] snip failed', err));
      },
      openPalette: (prefill) => openPalette(prefill),
      requestPower: (id: PowerId) => {
        const item = POWER_ITEMS.find((x) => x.id === id);
        if (!item) return;
        const total = item.delay || 0.9;
        setPower({ item, left: total, total });
      },
      goWs: (i) => L().engine.goWs(i),
      togglePin: (app) => {
        const cur = L().pinnedIds;
        const custom = L().customApps ?? {};
        if (cur.includes(app.id)) {
          updateSettingsRef.current({ pinnedApps: cur.map((x) => (x === app.id ? '' : x)) });
          toast(`removed ${app.name} from quick launch`, '⌂');
          return;
        }
        const { slots, replaced } = placeInDock(cur, app.id);
        updateSettingsRef.current({
          pinnedApps: slots,
          customApps: {
            ...custom,
            [app.id]: { label: app.name, path: app.path, icon_data_url: app.icon_data_url },
          },
        });
        toast(
          replaced
            ? `pinned ${app.name} (replaced ${custom[replaced]?.label ?? replaced})`
            : `pinned ${app.name} to quick launch`,
          '⌂',
        );
      },
      setSmooth: (on) => updateSettingsRef.current({ animationsEnabled: on }),
      setTempUnit: (unit) => updateSettingsRef.current({ temperatureUnit: unit }),
      setWallpaper: (entry, monitorId) => {
        void (async () => {
          try {
            if (monitorId) {
              await setMonitorWallpaper(monitorId, entry.path);
              toast(`display wallpaper → ${entry.name}`, '▣');
              return;
            }
            setWallpapers((list) => list.map((w) => ({ ...w, active: w.path === entry.path })));
            updateSettingsRef.current({ activeWallpaperPath: entry.path });
            if (await setDesktopWallpaper(entry.path)) {
              toast(`wallpaper → ${entry.name}`, '▣');
            } else {
              toast(`could not apply ${entry.name}`, '!');
              refreshWallpapers();
            }
          } catch (err) {
            console.warn('[tiling] could not set wallpaper', err);
            toast(`could not apply ${entry.name}`, '!');
            refreshWallpapers();
          }
        })();
      },
      selectSession: (id) => P().onSelectSession(id),
      openRemind: (date) => setRemind(date ?? isoDate(new Date(tick.get().nowMs))),
      setAppQuery,
      refreshWallpapers,
      refreshWeather: () => {
        msg('refreshing weather…');
        P().onRefreshWeather();
      },
      rescanApps: () => {
        msg('rescanning apps…');
        getInstalledApps(true)
          .then((list) => {
            setScanned(list);
            toast(`${list.length} apps found`, '↻');
          })
          .catch((err: unknown) => {
            console.warn('[tiling] app rescan failed', err);
            toast('app rescan failed', '!');
          });
      },
      addCustomApp: () => {
        void (async () => {
          try {
            const file = await pickExecutable();
            if (!file) return;
            const base = file.split(/[\\/]/).pop() || file;
            const name = base.replace(/\.[^/.]+$/, '');
            const id = `custom-${name.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`;
            updateSettingsRef.current({
              customApps: { ...(L().customApps ?? {}), [id]: { label: name, path: file } },
            });
            a.launch({ id, name, category: 'custom', path: file });
          } catch (err) {
            console.warn('[tiling] could not add app', err);
            toast('could not add app', '!');
          }
        })();
      },
      removeCustomApp: (app) => {
        const { [app.id]: _gone, ...rest } = L().customApps ?? {};
        updateSettingsRef.current({
          customApps: rest,
          pinnedApps: L().pinnedIds.map((x) => (x === app.id ? '' : x)),
          favoriteApps: L().favorites.filter((x) => x !== app.id),
        });
        toast(`removed ${app.name}`, '✗');
      },
      toggleFavorite: (app) => {
        const cur = L().favorites;
        const has = cur.includes(app.id);
        updateSettingsRef.current({
          favoriteApps: has ? cur.filter((x) => x !== app.id) : [app.id, ...cur],
        });
        toast(`${has ? 'removed' : 'added'} ${app.name} ${has ? 'from' : 'to'} favorites`, '♥');
      },
      pickWallpaperFolder: () => {
        void (async () => {
          try {
            const chosen = await pickWallpaperFolder(L().wallDir);
            if (!chosen) return;
            const entries = await setWallpaperDirectory(chosen);
            updateSettingsRef.current({ wallpaperDirectory: chosen });
            if (entries.length > 0) setWallpapers(entries);
            else refreshWallpapers();
            toast(`wallpaper folder → ${chosen.split(/[\\/]/).pop() || chosen}`, '▣');
          } catch (err) {
            console.warn('[tiling] could not change wallpaper folder', err);
            toast('could not change wallpaper folder', '!');
          }
        })();
      },
      setWall: (patch) => setWallState((s) => ({ ...s, ...patch })),
    };
    return a;
  }, [propsRef, tick, toast, msg, openPalette, refreshWallpapers]);

  /* latest-value mirrors, written after commit so render stays pure */
  useLayoutEffect(() => {
    panelOpenRef.current = panelOpen;
    sensitivityRef.current = settings.visualizerSensitivity || 1;
    colorsRef.current = colors;
    updateSettingsRef.current = updateSettings;
    actionsRef.current = actions;
    latest.current = {
      data,
      prefs,
      smooth,
      palette,
      help,
      remind,
      power,
      engine,
      pinnedIds,
      favorites: favoriteIds,
      customApps: settings.customApps,
      wallDir: settings.wallpaperDirectory,
      wsCount,
    };
  });

  /* ── now-playing toast when the track changes ── */
  const lastTitle = useRef(p.media.title);
  useEffect(() => {
    if (
      p.media.title &&
      p.media.title !== lastTitle.current &&
      p.media.title !== 'No Media Playing'
    ) {
      toast(`now playing: ${p.media.title}${p.media.artist ? ` — ${p.media.artist}` : ''}`, '♪');
    }
    lastTitle.current = p.media.title;
  }, [p.media.title, p.media.artist, toast]);

  /* ── power confirmation countdown ── */
  const finishPower = useCallback(
    (done: boolean) => {
      const cur = latest.current.power;
      setPower(null);
      if (!cur) return;
      if (!done) {
        msg('power action aborted');
        return;
      }
      toast(`${cur.item.label}…`, '⏻');
      executePowerAction(cur.item.id)
        .then(() => {
          if (cur.item.id !== 'lock') void setDropdownOpen(false);
        })
        .catch((err: unknown) => {
          console.warn(`[tiling] power action ${cur.item.id} failed`, err);
          toast(`${cur.item.label} failed`, '!');
        });
    },
    [msg, toast],
  );
  const powerActive = power !== null;
  // A countdown must not survive the panel closing: it would finish the next time Canopy opens.
  useEffect(() => {
    if (!panelOpen) setPower(null);
  }, [panelOpen]);
  useEffect(() => {
    if (!powerActive) return;
    const iv = window.setInterval(
      () => setPower((s) => (s ? { ...s, left: s.left - 0.25 } : s)),
      250,
    );
    return () => window.clearInterval(iv);
  }, [powerActive]);
  useEffect(() => {
    if (power && power.left <= 0) finishPower(true);
  }, [power, finishPower]);

  /* ── keyboard ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const L = latest.current;
      const a = actions;
      const k = e.key;
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'k') {
        e.preventDefault();
        if (L.palette) setPalette(null);
        else openPalette();
        return;
      }
      if (L.palette) return;
      if (L.power) {
        if (k === 'Escape') finishPower(false);
        else if (k === 'Enter') finishPower(true);
        return;
      }
      if (L.remind !== null) {
        if (k === 'Escape') {
          e.preventDefault();
          setRemind(null);
        }
        return;
      }
      if (L.help) {
        if (k === 'Escape' || k === '?' || k === 'q') setHelp(false);
        return;
      }
      if (isTextEntry(e.target)) {
        if (k === 'Escape' && e.target instanceof HTMLElement) e.target.blur();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (ownsKey(e)) return;
      if (k === ':') {
        e.preventDefault();
        openPalette();
        return;
      }
      if (k === '?') {
        setHelp(true);
        return;
      }
      if (k === 'r') {
        e.preventDefault();
        a.openRemind();
        return;
      }
      if (k === '`') {
        retract();
        return;
      }
      if (k === '/') {
        e.preventDefault();
        L.engine.goWs(APPS_WS);
        window.setTimeout(
          () => document.querySelector<HTMLInputElement>('[data-tl-appq]')?.focus(),
          30,
        );
        return;
      }
      if (L.engine.navKey(e)) return;
      const P = propsRef.current;
      if (k === ' ') {
        e.preventDefault();
        a.playPause();
      } else if (k === 'n') a.next();
      else if (k === 'p') a.prev();
      else if (k === ',') a.seek(Math.max(0, tick.get().position - 5));
      else if (k === '.') {
        const pos = tick.get().position;
        a.seek(Math.min(Math.max(0, P.effectiveDuration - 1), pos + 5));
      } else if (k === '-' || k === '_' || k === '=' || k === '+') {
        const v = clamp(P.volume + (k === '-' || k === '_' ? -5 : 5), 0, 100);
        a.setVolume(v);
        msg(`volume ${v}%`);
      } else if (k === 'm') a.toggleMute();
      else if (k === 'M') a.toggleMicMute();
      else if (k === 't') {
        const n = PALETTE_KEYS[(PALETTE_KEYS.indexOf(L.prefs.palette) + 1) % PALETTE_KEYS.length];
        a.setPref('palette', n);
        toast(`theme → ${n}`, '◐');
      } else if (k === 'a') {
        const opts = [...ACCENT_KEYS, 'album', 'wall'] as const;
        const cur = L.prefs.accent === 'auto' ? PAL[L.prefs.palette].acc : L.prefs.accent;
        const i = (opts as readonly string[]).indexOf(cur);
        const n = opts[(i + 1) % opts.length];
        a.setPref('accent', n);
        toast(`accent → ${n}`, '◐');
      } else if (/^F[1-6]$/.test(k)) {
        e.preventDefault();
        const app = dockApps(L.pinnedIds, L.data.installedApps, L.customApps)[Number(k[1]) - 1];
        if (app) a.launch(app);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions, openPalette, retract, finishPower, msg, toast, propsRef, tick]);

  /* ── derived chrome state ── */
  const running = useMemo(
    () => runningIds(installedApps, p.stats.top_processes),
    [installedApps, p.stats.top_processes],
  );
  // Only workspaces with a real live signal light up: media while playing, apps while one of the
  // busiest processes belongs to an installed app.
  const occupied = useMemo(
    () =>
      WORKSPACES.map((w) =>
        w.key === 'media' ? p.isMusicPlaying : w.key === 'apps' && running.size > 0,
      ),
    [p.isMusicPlaying, running.size],
  );
  const urgent = useMemo(
    () => WORKSPACES.map((w) => w.key === 'perf' && p.stats.cpu_usage > 85),
    [p.stats.cpu_usage],
  );
  const labels = useMemo(
    () =>
      WORKSPACES.map((def) =>
        paneLabels(def, {
          currentTime: labelDate,
          media: p.media,
          stats: p.stats,
          wallpapers,
          appcat: prefs.appcat,
          lyricsStatus,
        }),
      ),
    [labelDate, p.media, p.stats, wallpapers, prefs.appcat, lyricsStatus],
  );

  const mode = power
    ? 'POWER'
    : remind !== null
      ? 'REMIND'
      : help
        ? 'HELP'
        : palette
          ? 'CMD'
          : insert
            ? 'INSERT'
            : engine.swapFlash
              ? 'SWAP'
              : engine.zoom
                ? 'ZOOM'
                : 'NORMAL';
  const focusId = engine.focus[engine.ws];
  const paneTitle = labels[engine.ws][focusId]?.title ?? focusId;

  const onFocusCapture = (e: FocusEvent<HTMLElement>) => {
    if (isTextEntry(e.target) && !(e.target as HTMLElement).closest('.ov')) setInsert(true);
  };

  // A focused input that unmounts (a closed form) never fires blur: drop INSERT when focus left text entry.
  useEffect(() => {
    if (!insert) return;
    const id = window.setInterval(() => {
      if (!isTextEntry(document.activeElement)) setInsert(false);
    }, 400);
    return () => window.clearInterval(id);
  }, [insert]);

  useThemeLightnessLock(PAL[prefs.palette].light);
  // Only cross the light/dark line: a dark palette the user picked survives other dark modes.
  useAppThemeMode('tiling', (mode) => {
    if (mode === 'adaptive') return;
    const light = mode === 'light' || (mode === 'auto' && systemPrefersLight());
    if (PAL[prefs.palette].light === light) return;
    actions.setPref('palette', light ? 'latte' : DEFAULT_PREFS.palette);
  });

  const rootClass = [
    'cs-tiling',
    prefs.scan ? 'scan' : '',
    prefs.titlebars ? '' : 'notb',
    smooth ? '' : 'nosmooth',
    PAL[prefs.palette].light ? 'is-light' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <DataCtx.Provider value={data}>
      <ActionsCtx.Provider value={actions}>
        <MetaCtx.Provider value={meta}>
          <PlayCtx.Provider value={play}>
            <LiveCtx.Provider value={live}>
              <div
                className={rootClass}
                style={rootStyle}
                role="application"
                aria-label="Canopy tiling shell"
                onMouseDown={engine.onMouseDown}
                onFocus={onFocusCapture}
                onBlur={() => setInsert(false)}
              >
                <TopBar ws={engine.ws} count={wsCount} occupied={occupied} urgent={urgent} />
                <main className="tl-content" ref={contentRef}>
                  {WORKSPACES.slice(0, wsCount).map((def, i) => (
                    <Workspace
                      key={def.key}
                      def={def}
                      index={i}
                      active={i === engine.ws}
                      enter={engine.enter?.ws === i ? engine.enter.dir : null}
                      areas={engine.areas[def.key] ?? EMPTY_AREAS}
                      focusId={engine.focus[i]}
                      zoomId={i === engine.ws ? engine.zoom : null}
                      labels={labels[i]}
                      onZoomToggle={engine.zoomToggle}
                    />
                  ))}
                  <div className="tl-ring" ref={ringRef} />
                </main>
                <StatusBar
                  mode={mode}
                  ws={engine.ws}
                  paneTitle={paneTitle}
                  zoomed={engine.zoom !== null}
                  msg={msgState}
                />
                <Toasts items={toasts} />
                {palette ? (
                  <Palette
                    key={palette.key}
                    items={palette.items}
                    prefill={palette.prefill}
                    now={labelDate}
                    onRemind={addReminder}
                    onClose={() => setPalette(null)}
                  />
                ) : null}
                {help ? <Help onClose={() => setHelp(false)} /> : null}
                {remind !== null ? (
                  <RemindOverlay
                    now={labelDate}
                    date={remind}
                    onClose={() => setRemind(null)}
                    onAdded={remindToast}
                  />
                ) : null}
                {power ? (
                  <PowerModal
                    item={power.item}
                    left={power.left}
                    total={power.total}
                    onCancel={() => finishPower(false)}
                    onNow={() => finishPower(true)}
                  />
                ) : null}
              </div>
            </LiveCtx.Provider>
          </PlayCtx.Provider>
        </MetaCtx.Provider>
      </ActionsCtx.Provider>
    </DataCtx.Provider>
  );
});

export const TilingShell: React.FC<StyleShellProps> = (props) => {
  const propsRef = useRef(props);
  const [tick] = useState(() =>
    createTickStore({ position: props.effectivePosition, nowMs: props.currentTime.getTime() }),
  );
  useLayoutEffect(() => {
    propsRef.current = props;
    tick.set(props.effectivePosition, props.currentTime.getTime());
  });
  return (
    <TickCtx.Provider value={tick}>
      <TilingCore
        propsRef={propsRef}
        stats={props.stats}
        media={props.media}
        resolvedArtwork={props.resolvedArtwork}
        isMusicPlaying={props.isMusicPlaying}
        volume={props.volume}
        micVolume={props.micVolume}
        caffeineActive={props.caffeineActive}
        dndActive={props.dndActive}
        battery={props.battery}
        weather={props.weather}
        installedApps={props.installedApps}
        micMuted={props.micMuted}
        brightness={props.brightness}
        weatherLoading={props.weatherLoading}
        effectiveDuration={props.effectiveDuration}
      />
    </TickCtx.Provider>
  );
};
