import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { usePanelOpen } from '../../../hooks/usePanelOpen';
import {
  executePowerAction,
  launchApp,
  pickWallpaperFolder,
  reloadUi,
  setDropdownOpen,
  toggleCaffeine,
  toggleDnd,
  triggerScreenSnip,
} from '../../../services/hostBridge';
import { useMotionEnabled } from '../motion';
import { useThemeLightnessLock } from '../useThemeLightnessLock';
import { Board } from './Board';
import { type BoardState, useBoardState } from './board-state';
import { PROFILE_HUE, WIDGETS } from './catalog';
import { ClipContext, useClipboardState } from './clipboard';
import { type BentoApi, BentoContext } from './context';
import { Icon, type IconName } from './icons';
import { useLive, useLiveStore } from './live';
import { Drawer, Palette, type PaletteCommand, ProfileMenu } from './overlays';
import { usePrefs } from './prefs';
import { RadioContext, useRadiosState } from './radios';
import { SessionContext, useSessionsState } from './sessions';
import { AppsTab } from './tabs/AppsTab';
import { ConnectTab } from './tabs/ConnectTab';
import { MediaTab, type MediaView } from './tabs/MediaTab';
import { PerformanceTab } from './tabs/PerformanceTab';
import { PowerTab } from './tabs/PowerTab';
import { SettingsTab } from './tabs/SettingsTab';
import { TerminalTab } from './tabs/TerminalTab';
import { WallpaperTab } from './tabs/WallpaperTab';
import { WeatherTab } from './tabs/WeatherTab';
import { Telemetry, TelemetryContext } from './telemetry';
import { type ThemeChoice, ThemeContext, useThemeState } from './theme';
import { setTickSuspended, setTickThrottled, useTick, watchDocumentVisibility } from './ticker';
import { TimerContext, useTimerState } from './timer';
import { useToast } from './toast';
import type { BentoTab, CssVars } from './types';
import { Seg, ViewActiveContext } from './ui';
import { isTypingTarget } from './util';
import { updateFFT } from './viz';
import './bento.css';

interface TabDef {
  id: BentoTab;
  label: string;
  icon: IconName;
  /** Settings flag that shows the tab; absent = always shown (same set as the classic header). */
  flag?:
    | 'showPerformanceTab'
    | 'showAppsTab'
    | 'showWallpaperTab'
    | 'showWeatherTab'
    | 'showTerminalTab'
    | 'showNetworkTab';
}

const TABS: ReadonlyArray<TabDef> = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'media', label: 'Media', icon: 'music' },
  { id: 'performance', label: 'Performance', icon: 'activity', flag: 'showPerformanceTab' },
  { id: 'apps', label: 'Apps', icon: 'apps', flag: 'showAppsTab' },
  { id: 'wallpaper', label: 'Wallpaper', icon: 'image', flag: 'showWallpaperTab' },
  { id: 'weather', label: 'Weather', icon: 'cloudsun', flag: 'showWeatherTab' },
  { id: 'terminal', label: 'Developer', icon: 'terminal', flag: 'showTerminalTab' },
  { id: 'connect', label: 'Connect', icon: 'wifi', flag: 'showNetworkTab' },
  { id: 'power', label: 'Power', icon: 'power' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
];

const THEME_ORDER: readonly ThemeChoice[] = ['canopy', 'light', 'adaptive'];

function HeaderClock() {
  const now = useLive((p) => p.currentTime);
  const { settings } = useSettings();
  const text = now.toLocaleTimeString(settings.clockFormat === '12h' ? 'en-US' : 'en-GB', {
    hour: settings.clockFormat === '12h' ? 'numeric' : '2-digit',
    minute: '2-digit',
    hour12: settings.clockFormat === '12h',
  });
  return <div className="clockc">{text}</div>;
}

/** Mounts non-dashboard tabs on demand and keeps the previous one around while it fades out. */
function useViewStack(tab: BentoTab) {
  const [mounted, setMounted] = useState<BentoTab[]>(tab === 'dashboard' ? [] : [tab]);
  const [shown, setShown] = useState<BentoTab>(tab);
  useEffect(() => {
    if (tab !== 'dashboard') setMounted((m) => (m.includes(tab) ? m : [...m, tab]));
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setShown(tab));
    });
    const prune = window.setTimeout(() => setMounted((m) => m.filter((t) => t === tab)), 520);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      window.clearTimeout(prune);
    };
  }, [tab]);
  return { mounted, shown };
}

function TabBody({
  id,
  board,
  mediaView,
  onMediaView,
}: {
  id: BentoTab;
  board: BoardState;
  mediaView: MediaView;
  onMediaView: (view: MediaView) => void;
}) {
  switch (id) {
    case 'media':
      return <MediaTab view={mediaView} onView={onMediaView} />;
    case 'performance':
      return <PerformanceTab />;
    case 'apps':
      return <AppsTab />;
    case 'wallpaper':
      return <WallpaperTab />;
    case 'weather':
      return <WeatherTab />;
    case 'terminal':
      return <TerminalTab />;
    case 'connect':
      return <ConnectTab />;
    case 'power':
      return <PowerTab />;
    case 'settings':
      return <SettingsTab board={board} />;
    default:
      return null;
  }
}

export const BentoRoot = memo(function BentoRoot({
  onPanel,
}: {
  onPanel: (el: HTMLDivElement | null) => void;
}) {
  const toast = useToast();
  const store = useLiveStore();
  const { settings, updateSettings } = useSettings();
  const installedApps = useLive((p) => p.installedApps);
  const panelOpen = usePanelOpen();
  const motion = useMotionEnabled(settings.animationsEnabled);
  const artwork = useLive((p) => p.resolvedArtwork);
  const playing = useLive((p) => p.isMusicPlaying);
  const [prefs, patchPrefs] = usePrefs();
  const theme = useThemeState(prefs, patchPrefs, artwork, playing);
  useThemeLightnessLock(theme.info.light);
  // Mirror app-level theme mode changes into Bento so switching themes feels consistent.
  const prevAppThemeRef = useRef(settings.themeMode);
  useEffect(() => {
    if (prevAppThemeRef.current === settings.themeMode) return;
    prevAppThemeRef.current = settings.themeMode;
    if (settings.themeMode === 'light') patchPrefs({ theme: 'light' });
    else if (settings.themeMode === 'adaptive') patchPrefs({ theme: 'adaptive' });
    else if (settings.themeMode === 'dark' || settings.themeMode === 'canopy') {
      patchPrefs({ theme: 'canopy' });
    } else if (settings.themeMode === 'auto') {
      const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
      patchPrefs({ theme: prefersLight ? 'light' : 'canopy' });
    }
  }, [settings.themeMode, patchPrefs]);
  const board = useBoardState(toast);

  const [tab, setTab] = useState<BentoTab>('dashboard');
  const [mediaView, setMediaView] = useState<MediaView>('lyrics');
  const tabs = useMemo(
    () => TABS.filter((t) => t.flag === undefined || settings[t.flag] === true),
    [settings],
  );
  // A tab switched off in Settings while open sends the user back to the board, like the classic header.
  useEffect(() => {
    if (!tabs.some((t) => t.id === tab)) setTab('dashboard');
  }, [tabs, tab]);
  const [editing, setEditing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden');
  const active = panelOpen && pageVisible;
  const { mounted, shown } = useViewStack(tab);

  const radios = useRadiosState(active, toast);
  const sessions = useSessionsState(active, toast);
  const clipboard = useClipboardState(active);
  const timer = useTimerState(toast);
  const telemetry = useMemo(() => new Telemetry(), []);

  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    const stopWatching = watchDocumentVisibility();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stopWatching();
    };
  }, []);

  useEffect(() => {
    setTickSuspended(prefs.sleep ? !panelOpen : false);
    return () => setTickSuspended(false);
  }, [panelOpen, prefs.sleep]);

  useEffect(() => {
    setTickThrottled(!motion);
    return () => setTickThrottled(false);
  }, [motion]);

  // Telemetry: host stats every ~1.5 s.
  useEffect(() => {
    if (!active) return;
    telemetry.sample(store.get().stats);
    const sampler = window.setInterval(() => telemetry.sample(store.get().stats), 1500);
    return () => window.clearInterval(sampler);
  }, [active, store, telemetry]);

  useTick(() => {
    const live = store.get();
    updateFFT(live.spectrumBands, live.isMusicPlaying, settings.visualizerSensitivity || 1);
  });

  /* ------------------------------------------------ actions */

  const closeOverlays = useCallback(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, []);

  const setEdit = useCallback(
    (on: boolean) => {
      if (on) setTab('dashboard');
      setEditing(on);
      if (on) {
        toast('Drag to reorder · corner to resize · S/M/L chips · ✕ removes', {
          icon: 'pencil',
          ms: 3800,
        });
      } else {
        closeOverlays();
        toast(`Layout saved to “${board.active}”`);
      }
    },
    [board.active, closeOverlays, toast],
  );

  const go = useCallback(
    (next: BentoTab) => {
      if (next === tab) return;
      if (editing) setEdit(false);
      closeOverlays();
      setTab(next);
    },
    [closeOverlays, editing, setEdit, tab],
  );

  const openDrawer = useCallback(() => {
    if (!editing) setEdit(true);
    setMenuOpen(false);
    setDrawerOpen(true);
  }, [editing, setEdit]);

  const cycleTheme = useCallback(() => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(theme.info.choice) + 1) % THEME_ORDER.length];
    theme.info.setChoice(next);
    toast(
      `Theme · ${next === 'adaptive' ? 'Adaptive (album art)' : next[0].toUpperCase() + next.slice(1)}`,
      { icon: 'palette', ms: 1800 },
    );
  }, [theme.info, toast]);

  const launch = useCallback(
    (path: string, label: string, closePanel = false) => {
      launchApp(path)
        .then((ok) => {
          if (!ok) {
            toast(`Could not launch ${label}`, { icon: 'x' });
          } else if (closePanel) {
            void setDropdownOpen(false);
          } else {
            toast(`Launching ${label}…`, { icon: 'bolt', ms: 1800 });
          }
        })
        .catch((error: unknown) => {
          console.warn(`[bento] launch of ${label} failed`, error);
          toast(`Could not launch ${label}`, { icon: 'x' });
        });
    },
    [toast],
  );

  const api = useMemo<BentoApi>(
    () => ({ tab, go, prefs, patchPrefs, launch }),
    [tab, go, prefs, patchPrefs, launch],
  );

  const commands = useMemo<PaletteCommand[]>(() => {
    const live = () => store.get();
    const failed = (what: string) => (error: unknown) => {
      console.warn(`[bento] ${what} failed`, error);
      toast(`${what} failed`, { icon: 'x' });
    };
    return [
      ...tabs.map((t, i) => ({
        title: `Go to ${t.label}`,
        icon: t.icon,
        shortcut: i === 9 ? '0' : String(i + 1),
        run: () => go(t.id),
      })),
      {
        title: 'View Synced Lyrics',
        icon: 'music' as const,
        shortcut: '',
        run: () => {
          setMediaView('lyrics');
          go('media');
        },
      },
      {
        title: 'Open Volume Mixer',
        icon: 'sliders' as const,
        shortcut: '',
        run: () => {
          setMediaView('mixer');
          go('media');
        },
      },
      {
        title: 'Choose Audio Devices',
        icon: 'headphones' as const,
        shortcut: '',
        run: () => {
          setMediaView('devices');
          go('media');
        },
      },
      ...(settings.showPerformanceTab
        ? [
            {
              title: 'View Cores & System Details',
              icon: 'cpu' as const,
              shortcut: '',
              run: () => go('performance'),
            },
          ]
        : []),
      ...Object.keys(board.profiles).map((name) => ({
        title: `Switch profile · ${name}`,
        icon: 'layout' as const,
        shortcut: 'P',
        run: () => {
          go('dashboard');
          board.switchProfile(name);
        },
      })),
      { title: 'Edit layout', icon: 'pencil', shortcut: 'E', run: () => setEdit(!editing) },
      { title: 'Open widget drawer', icon: 'plus', shortcut: 'A', run: openDrawer },
      { title: 'Cycle theme', icon: 'palette', shortcut: 'T', run: cycleTheme },
      {
        title: 'Play / pause',
        icon: 'play',
        shortcut: 'Space',
        run: () => live().onPlayPause(),
      },
      { title: 'Next track', icon: 'next', shortcut: 'N', run: () => live().onNext() },
      { title: 'Previous track', icon: 'prev', shortcut: '', run: () => live().onPrev() },
      {
        title: 'Toggle microphone mute',
        icon: 'mic-off',
        shortcut: '',
        run: () => live().onMicMuteToggle(),
      },
      {
        title: 'Toggle Awake (keep PC on)',
        icon: 'coffee',
        shortcut: '',
        run: () =>
          void toggleCaffeine()
            .then((res) => {
              live().setCaffeineActive(res.enabled);
              toast(res.enabled ? 'Keeping PC awake' : 'Awake off', { icon: 'coffee', ms: 1500 });
            })
            .catch(failed('Awake')),
      },
      {
        title: 'Toggle Do Not Disturb',
        icon: 'belloff',
        shortcut: '',
        run: () =>
          void toggleDnd()
            .then((res) => {
              live().setDndActive(res.enabled);
              toast(res.enabled ? 'Do Not Disturb on' : 'Do Not Disturb off', {
                icon: 'belloff',
                ms: 1500,
              });
            })
            .catch(failed('Do Not Disturb')),
      },
      {
        title: 'Screen Snip',
        icon: 'scissors',
        shortcut: '',
        run: () => void triggerScreenSnip().catch(failed('Screen snip')),
      },
      {
        title: 'Open Wallpaper Folder',
        icon: 'folder',
        shortcut: '',
        run: () =>
          void pickWallpaperFolder()
            .then((dir) => {
              if (dir) {
                updateSettings({ wallpaperDirectory: dir });
                toast('Wallpaper folder changed', { icon: 'folder', ms: 1600 });
              }
            })
            .catch(failed('Wallpaper folder')),
      },
      {
        title: 'Lock Workstation',
        icon: 'lock',
        shortcut: '',
        run: () => void executePowerAction('lock').catch(failed('Lock')),
      },
      {
        title: 'Sleep PC',
        icon: 'moon',
        shortcut: '',
        run: () => {
          void setDropdownOpen(false);
          void executePowerAction('sleep').catch(failed('Sleep'));
        },
      },
      {
        title: 'Reload Canopy UI',
        icon: 'refresh',
        shortcut: '',
        run: () => void reloadUi().catch(() => window.location.reload()),
      },
      ...(Object.keys(WIDGETS) as Array<keyof typeof WIDGETS>).map((id) => {
        const present = board.items.some((i) => i.id === id);
        return {
          title: `${present ? 'Remove' : 'Add'} widget · ${WIDGETS[id].name}`,
          icon: WIDGETS[id].icon,
          shortcut: '',
          run: () => {
            go('dashboard');
            if (present) board.remove(id);
            else board.add(id);
          },
        };
      }),
      ...installedApps.slice(0, 40).map((app) => ({
        title: `Launch ${app.name}`,
        icon: 'play' as const,
        shortcut: app.category || 'App',
        run: () => launch(app.path || app.name, app.name, true),
      })),
    ];
  }, [
    board,
    cycleTheme,
    editing,
    go,
    installedApps,
    launch,
    openDrawer,
    setEdit,
    settings.showPerformanceTab,
    store,
    tabs,
    toast,
    updateSettings,
  ]);

  /* ------------------------------------------------ keyboard */

  // Refreshed after every commit so the window listener always sees current state; the listener
  // itself is registered once below and calls through the ref.
  const onKey = useRef<((event: KeyboardEvent) => void) | null>(null);
  useLayoutEffect(() => {
    onKey.current = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        let handled = true;
        if (paletteOpen) setPaletteOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
        else if (menuOpen) setMenuOpen(false);
        else if (editing) setEdit(false);
        else handled = false;
        if (handled) {
          event.stopPropagation();
          event.preventDefault();
        }
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        if ((event.key === 'p' || event.key === 'P') && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          setPaletteOpen(true);
          return;
        }
        if ((event.key === 'k' || event.key === 'K') && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          setPaletteOpen(true);
        }
        return;
      }
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      const live = store.get();
      if (key >= '0' && key <= '9') {
        const target = tabs[key === '0' ? 9 : Number(key) - 1];
        if (target) go(target.id);
      } else if (key === 'e') setEdit(!editing);
      else if (key === 'a') openDrawer();
      else if (key === 'p') {
        go('dashboard');
        board.cycleProfile();
      } else if (key === ' ') {
        const target = event.target;
        if (
          target instanceof Element &&
          target.closest('button, [role="slider"], [role="switch"]')
        ) {
          return;
        }
        event.preventDefault();
        live.onPlayPause();
      } else if (key === 'n') live.onNext();
      else if (key === 't') cycleTheme();
      else if (key === '/') {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
  });

  useEffect(() => {
    const handler = (event: KeyboardEvent) => onKey.current?.(event);
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, []);

  // Clicking away from the profile menu dismisses it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.pm, .pp-btn')) return;
      setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menuOpen]);

  /* ------------------------------------------------ render */

  const profileHue = PROFILE_HUE[board.active] ?? theme.info.accent.h;
  const dot: CssVars = {
    background: `hsl(${profileHue} 60% 62%)`,
    boxShadow: `0 0 8px hsl(${profileHue} 60% 62%)`,
  };
  const panelClass = [
    'panel',
    `tab-${tab}`,
    editing ? 'editing' : '',
    prefs.guides ? '' : 'noguides',
    prefs.wiggle ? '' : 'nowig',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ThemeContext.Provider value={theme.info}>
      <BentoContext.Provider value={api}>
        <TelemetryContext.Provider value={telemetry}>
          <RadioContext.Provider value={radios}>
            <SessionContext.Provider value={sessions}>
              <ClipContext.Provider value={clipboard}>
                <TimerContext.Provider value={timer}>
                  <div
                    className={motion ? 'cs-bento' : 'cs-bento no-motion'}
                    data-theme={theme.info.light ? 'light' : 'dark'}
                    style={theme.vars}
                  >
                    <div className={panelClass} ref={onPanel}>
                      <header className="top">
                        <div className="logo" title="Canopy" />
                        <Seg
                          variant="nav"
                          label="Sections"
                          value={tab}
                          onChange={go}
                          options={tabs.map((t, i) => ({
                            value: t.id,
                            label: t.label,
                            icon: t.icon,
                            title: `${t.label}  [${i + 1}]`,
                          }))}
                        />
                        <div className="tools">
                          <div className="dash-only">
                            {editing ? (
                              <button
                                type="button"
                                className="btn sq"
                                title="Widgets"
                                aria-label="Widgets"
                                onClick={() => (drawerOpen ? setDrawerOpen(false) : openDrawer())}
                              >
                                <Icon name="plus" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn pp-btn"
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              onClick={() => {
                                setDrawerOpen(false);
                                setMenuOpen((open) => !open);
                              }}
                            >
                              <span className="dot" style={dot} />
                              <b>{board.active}</b>
                              <Icon name="chev" />
                            </button>
                            <button
                              type="button"
                              className={editing ? 'btn pri' : 'btn'}
                              onClick={() => setEdit(!editing)}
                            >
                              <Icon name={editing ? 'check' : 'pencil'} />
                              <span>{editing ? 'Done' : 'Edit layout'}</span>
                            </button>
                          </div>
                          <HeaderClock />
                        </div>
                      </header>

                      <section
                        className={
                          shown === 'dashboard' ? 'view on v-dashboard' : 'view v-dashboard'
                        }
                        aria-hidden={shown !== 'dashboard'}
                        {...(shown !== 'dashboard' ? ({ inert: '' } as object) : {})}
                      >
                        <ViewActiveContext.Provider value={shown === 'dashboard'}>
                          <Board
                            items={board.items}
                            editing={editing}
                            staggerKey={board.staggerKey}
                            onReorder={board.reorder}
                            onResize={board.setSize}
                            onRemove={board.remove}
                          />
                        </ViewActiveContext.Provider>
                      </section>
                      {mounted.map((id) => (
                        <section
                          key={id}
                          className={shown === id ? 'view on' : 'view'}
                          aria-hidden={shown !== id}
                          {...(shown !== id ? ({ inert: '' } as object) : {})}
                        >
                          <ViewActiveContext.Provider value={shown === id}>
                            <TabBody
                              id={id}
                              board={board}
                              mediaView={mediaView}
                              onMediaView={setMediaView}
                            />
                          </ViewActiveContext.Provider>
                        </section>
                      ))}

                      <Drawer
                        open={drawerOpen}
                        items={board.items}
                        onToggle={(id, present) => (present ? board.remove(id) : board.add(id))}
                      />
                      <ProfileMenu
                        open={menuOpen}
                        profiles={board.profiles}
                        active={board.active}
                        items={board.items}
                        onSwitch={(name) => {
                          board.switchProfile(name);
                          setMenuOpen(false);
                        }}
                        onDelete={board.deleteProfile}
                        onSave={board.saveAs}
                        onReset={() => {
                          board.resetActive();
                          setMenuOpen(false);
                        }}
                      />
                      <Palette
                        open={paletteOpen}
                        commands={commands}
                        onClose={() => setPaletteOpen(false)}
                      />
                    </div>
                  </div>
                </TimerContext.Provider>
              </ClipContext.Provider>
            </SessionContext.Provider>
          </RadioContext.Provider>
        </TelemetryContext.Provider>
      </BentoContext.Provider>
    </ThemeContext.Provider>
  );
});
