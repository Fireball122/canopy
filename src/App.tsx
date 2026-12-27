import {
  Activity,
  AppWindow,
  Battery,
  BatteryCharging,
  BellOff,
  CloudSun,
  Coffee,
  Cpu,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Lock,
  Mic2,
  Moon,
  Music,
  Palette,
  Play,
  Power as PowerIcon,
  RefreshCw,
  Scissors,
  Search,
  Settings as SettingsIcon,
  SkipForward,
  Sliders,
  Terminal as TerminalIcon,
  Wifi,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CommandPalette, type CommandPaletteItem } from './components/CommandPalette';
import { DropletNotification } from './components/DropletNotification';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  isUiStyleId,
  UI_STYLE_IDS,
  UI_STYLE_META,
  type UiStyleId,
  UNDER_DEVELOPMENT_LABEL,
} from './components/settings/styleChoices';
import { TabBar, type TabBarItem } from './components/TabBar';
import {
  type CanopySettings,
  isTabId,
  SettingsProvider,
  type TabId,
  useSettings,
} from './context/SettingsContext';
import { useAlbumArt } from './hooks/useAlbumArt';
import { usePanelOpen } from './hooks/usePanelOpen';
import { knownDuration, usePlaybackClock } from './hooks/usePlaybackClock';
import {
  type BatteryStatus,
  executePowerAction,
  getAudioSpectrum,
  getBatteryStatus,
  getBrightness,
  getCaffeineStatus,
  getDesktopMonitorThumbnail,
  getDndStatus,
  getInstalledApps,
  getMasterVolume,
  getMediaInfo,
  getMicState,
  getSystemStats,
  getWallpapers,
  type InstalledAppItem,
  isWebViewHost,
  launchApp,
  type MediaInfo,
  mediaNext,
  mediaPlayPause,
  mediaPrev,
  mediaSeek,
  notifyTabSwitched,
  pickWallpaperFolder,
  reloadUi,
  type SystemStats,
  selectMediaSession,
  setAudioVolume,
  setBrightness,
  setDesktopWallpaper,
  setDropdownOpen,
  setHostConfig,
  setMasterVolume,
  setTopHoverTrigger,
  toggleCaffeine,
  toggleDnd,
  triggerScreenSnip,
  type WallpaperEntry,
  setMicMute as writeMicMute,
  setMicVolume as writeMicVolume,
} from './services/hostBridge';
import {
  applyThemeFromImageSrc,
  applyThemeModeFallback,
  applyThemePalette,
  initializeSystemThemeWatcher,
} from './services/palette';
import { windUnitFor } from './services/regionDefaults';
import { getSpectrum, SILENT_BANDS, setSpectrum, subscribeSpectrum } from './services/spectrum';
import { fetchWeather, type WeatherData } from './services/weather';
import { ShellBoundary } from './shellBoundary';
import type { StyleShellProps } from './views/styles/types';
import { useReminderHostSync } from './views/styles/useReminders';

const STYLE_SHELLS = {
  island: lazy(() =>
    import('./views/styles/IslandShell').then((m) => ({ default: m.IslandShell })),
  ),
  tiling: lazy(() =>
    import('./views/styles/TilingShell').then((m) => ({ default: m.TilingShell })),
  ),
  aurora: lazy(() =>
    import('./views/styles/AuroraShell').then((m) => ({ default: m.AuroraShell })),
  ),
  bento: lazy(() => import('./views/styles/BentoShell').then((m) => ({ default: m.BentoShell }))),
};

// One chunk for all classic views: shell styles never download them.
const loadClassicViews = () => import('./classicViews');
const AppsView = lazy(() => loadClassicViews().then((m) => ({ default: m.AppsView })));
const DashboardView = lazy(() => loadClassicViews().then((m) => ({ default: m.DashboardView })));
const MediaView = lazy(() => loadClassicViews().then((m) => ({ default: m.MediaView })));
const NetworkView = lazy(() => loadClassicViews().then((m) => ({ default: m.NetworkView })));
const PerformanceView = lazy(() =>
  loadClassicViews().then((m) => ({ default: m.PerformanceView })),
);
const PowerView = lazy(() => loadClassicViews().then((m) => ({ default: m.PowerView })));
const SettingsView = lazy(() => loadClassicViews().then((m) => ({ default: m.SettingsView })));
const TerminalView = lazy(() => loadClassicViews().then((m) => ({ default: m.TerminalView })));
const WallpaperView = lazy(() => loadClassicViews().then((m) => ({ default: m.WallpaperView })));
const WeatherView = lazy(() => loadClassicViews().then((m) => ({ default: m.WeatherView })));

/**
 * Structural equality for polled bridge payloads. State setters use it to return the previous
 * object when a snapshot is unchanged, so React skips the render entirely.
 */
function samePayload(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((item, index) => samePayload(item, b[index]));
  }
  // Plain JSON payloads: structural view over keys only, no shape claim is made.
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord);
  const bKeys = Object.keys(bRecord);
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  return aKeys.every((key) => samePayload(aRecord[key], bRecord[key]));
}

const THEME_COMMANDS: ReadonlyArray<{ mode: CanopySettings['themeMode']; label: string }> = [
  { mode: 'canopy', label: 'Canopy Forest Theme' },
  { mode: 'dark', label: 'Dark Theme' },
  { mode: 'light', label: 'Light Theme' },
  { mode: 'adaptive', label: 'Wallpaper Colors' },
  { mode: 'auto', label: 'Windows Light/Dark Setting' },
];

/** The bridge already shows a toast for a failed command; this keeps the cause in the log. */
function logCommandFailure(action: string): (error: unknown) => void {
  return (error) => console.warn(`[palette] ${action} failed:`, error);
}

const DEFAULT_WEATHER: WeatherData = {
  isLive: false,
  updatedAt: 0,
  temp: 0,
  condition: 'Unavailable',
  code: -1,
  feelsLike: 0,
  humidity: 0,
  windSpeed: 0,
  windUnit: windUnitFor('celsius'),
  high: 0,
  low: 0,
  locationName: 'Weather unavailable',
  unit: 'celsius',
  unitSymbol: '°C',
  hourly: [],
  daily: [],
};

const QUICK_LAUNCH_SLOTS = 6;

/**
 * Places an app into the fixed six-slot Quick Launch dock: the first empty slot when there is room,
 * otherwise the last occupied slot so the other positions never renumber.
 */
function placeInQuickLaunch(
  pinnedApps: string[],
  appId: string,
): { slots: string[]; replacedId: string } {
  const slots = Array.from({ length: QUICK_LAUNCH_SLOTS }, (_, index) => pinnedApps[index] ?? '');
  const emptyIndex = slots.indexOf('');
  if (emptyIndex !== -1) {
    slots[emptyIndex] = appId;
    return { slots, replacedId: '' };
  }

  const replacedId = slots[QUICK_LAUNCH_SLOTS - 1];
  slots[QUICK_LAUNCH_SLOTS - 1] = appId;
  return { slots, replacedId };
}

const TopHoverTrigger: React.FC<{ visible: boolean }> = ({ visible }) => {
  if (!visible) return null;
  return (
    // Top-screen 2px transparent trigger strip: hover the top edge to summon Canopy.
    <div
      className="fixed top-0 left-0 right-0 h-[2px] z-50 bg-transparent pointer-events-auto cursor-pointer"
      onMouseEnter={() => {
        void setDropdownOpen(true);
      }}
      title="Hover top edge to summon Canopy"
    />
  );
};

const CanopyShellContent: React.FC = () => {
  const { settings, updateSettings } = useSettings();

  const devStyleOverride = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get('uiStyle')
    : null;
  const activeUiStyle: UiStyleId = isUiStyleId(devStyleOverride)
    ? devStyleOverride
    : (settings.uiStyle ?? 'classic');
  const isClassic = activeUiStyle === 'classic';
  // Bento, Tiling and Island ship their own Ctrl+K/Ctrl+P command palette.
  // Aurora currently uses Ctrl+K to jump to Apps search, so it keeps the global palette on Ctrl+P.
  const hasGlobalPalette = isClassic || activeUiStyle === 'aurora';

  // Preload alternate style shell chunks on idle so switching styles is instant with no blank flash.
  useEffect(() => {
    const preloadAll = () => {
      void import('./views/styles/AuroraShell');
      void import('./views/styles/BentoShell');
      void import('./views/styles/IslandShell');
      void import('./views/styles/TilingShell');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(preloadAll, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(preloadAll, 1200);
    return () => window.clearTimeout(id);
  }, []);

  // Release the native Island pill state only when actually leaving the Island style (never on
  // transient React StrictMode or ErrorBoundary remounts inside IslandCore).
  const prevUiStyleRef = useRef<UiStyleId>(activeUiStyle);
  useEffect(() => {
    if (prevUiStyleRef.current === 'island' && activeUiStyle !== 'island') {
      setHostConfig({ islandPill: false }).catch((err: unknown) =>
        console.warn('[App] could not release island pill preference:', err),
      );
    }
    prevUiStyleRef.current = activeUiStyle;
  }, [activeUiStyle]);

  // Panel visibility sourced straight from the host events so every poll can stand down.
  const panelOpen = usePanelOpen();
  const [pageVisible, setPageVisible] = useState<boolean>(
    () => document.visibilityState !== 'hidden',
  );
  const shellActive = panelOpen && pageVisible;

  useEffect(() => {
    const onVisibilityChange = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Always initialize to 'dashboard' on startup and clear any legacy stored tab state
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Clock state
  const [now, setNow] = useState<Date>(() => new Date());

  // System stats state (polled every 1500ms). Starts neutral: the first poll fires on mount, and
  // placeholder figures would be shown as if they were this machine's.
  const [stats, setStats] = useState<SystemStats>({
    cpu_usage: 0,
    cpu_temp_c: null,
    gpu_usage: null,
    gpu_temp_c: null,
    core_usages: [],
    top_processes: [],
    net_down_kbps: 0,
    net_up_kbps: 0,
    ram_usage: 0,
    ram_used_gb: 0,
    ram_total_gb: 0,
    disk_usage: 0,
    disk_used_gb: 0,
    disk_total_gb: 0,
    uptime_formatted: '',
    hostname: '',
    os_name: '',
    username: '',
  });

  // Media state (polled every 800ms). Starts as the host's idle snapshot so no placeholder track
  // is displayed (or looked up on iTunes) before the first poll lands.
  const [media, setMedia] = useState<MediaInfo>({
    title: 'No media',
    artist: 'Idle',
    album: '',
    is_playing: false,
    position_secs: 0,
    duration_secs: 0,
    artwork_url: null,
    source_app: 'System Audio',
    sessions: [],
  });

  // Master Volume & Display Brightness state
  const [volume, setVolume] = useState<number>(68);
  const [brightness, setBrightnessState] = useState<number>(82);
  const brightnessKnownRef = useRef(true);

  // Wallpapers state
  const [wallpapers, setWallpapers] = useState<WallpaperEntry[]>([]);
  const [wallpaperStatus, setWallpaperStatus] = useState<string>('');

  // Weather state
  const [weather, setWeather] = useState<WeatherData>(DEFAULT_WEATHER);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);

  const [appPickerMode, setAppPickerMode] = useState<boolean>(false);

  // Microphone slider (host-backed) + battery chip state
  const [micVolume, setMicVolume] = useState<number>(75);
  const [micMuted, setMicMuted] = useState<boolean>(false);
  const [battery, setBattery] = useState<BatteryStatus | null>(null);
  const [installedApps, setInstalledApps] = useState<InstalledAppItem[]>([]);

  // Load installed apps for Command Palette launching
  useEffect(() => {
    let mounted = true;
    getInstalledApps()
      .then((apps) => {
        if (mounted && Array.isArray(apps)) setInstalledApps(apps);
      })
      .catch((error: unknown) => console.warn('Installed apps failed to load:', error));
    return () => {
      mounted = false;
    };
  }, []);
  const isMusicPlaying = Boolean(media.is_playing);
  const resolvedArtwork = useAlbumArt(media.title, media.artist, media.artwork_url);

  // The spectrum costs 25 RPCs/s: poll only while audio is playing and visible. Frames go to the
  // spectrum store, never to state here, so only the visualizers re-render (all styles share it).
  const spectrumWanted =
    shellActive &&
    isMusicPlaying &&
    (!isClassic || activeTab === 'dashboard' || activeTab === 'media');
  const spectrumInFlightRef = useRef<boolean>(false);
  useEffect(() => {
    if (!spectrumWanted) {
      setSpectrum(SILENT_BANDS);
      return;
    }
    let active = true;
    const poll = async () => {
      if (spectrumInFlightRef.current) return;
      spectrumInFlightRef.current = true;
      try {
        const bands = await getAudioSpectrum();
        if (active && Array.isArray(bands) && bands.length > 0) {
          setSpectrum(bands);
        }
      } catch (error) {
        console.warn('Spectrum poll failed:', error);
      } finally {
        spectrumInFlightRef.current = false;
      }
    };
    void poll();
    const timer = window.setInterval(poll, 40);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [spectrumWanted]);

  // Bass glow on the Classic frame: written straight to the element for the same reason.
  const classicShellRef = useRef<HTMLDivElement | null>(null);
  const bassGlow = isClassic && isMusicPlaying && settings.animationsEnabled;
  const bassGain = 0.55 * (settings.visualizerSensitivity || 1);
  useEffect(() => {
    const shell = classicShellRef.current;
    if (!bassGlow || !shell) return;
    const paint = () => {
      const [a = 0, b = 0, c = 0, d = 0] = getSpectrum();
      shell.style.setProperty('--canopy-bass', Math.min(1, (a + b + c + d) * bassGain).toFixed(3));
    };
    paint();
    const unsubscribe = subscribeSpectrum(paint);
    return () => {
      unsubscribe();
      shell.style.removeProperty('--canopy-bass');
    };
  }, [bassGlow, bassGain]);

  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [paletteQuery, setPaletteQuery] = useState<string>('');
  const [caffeineActive, setCaffeineActive] = useState<boolean>(false);
  const [dndActive, setDndActive] = useState<boolean>(false);
  const [mediaSubView, setMediaSubView] = useState<'main' | 'lyrics' | 'mixer'>('main');
  const [performanceDetails, setPerformanceDetails] = useState<boolean>(false);

  useEffect(() => {
    void getCaffeineStatus()
      .then((s) => setCaffeineActive(s.enabled))
      .catch((error: unknown) => console.warn('Caffeine status failed to load:', error));
    void getDndStatus()
      .then((s) => setDndActive(s.enabled))
      .catch((error: unknown) => console.warn('DND status failed to load:', error));
  }, []);

  // Theme changes pushed by the host (`canopy:theme-changed`) are owned by SettingsProvider.
  useEffect(() => {
    const handleNavigateTab = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      if (detail && typeof detail === 'object' && 'tab' in detail && isTabId(detail.tab)) {
        setActiveTab(detail.tab);
      }
    };
    window.addEventListener('canopy:navigate_tab', handleNavigateTab);

    return () => {
      window.removeEventListener('canopy:navigate_tab', handleNavigateTab);
    };
  }, []);

  const selectTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    void notifyTabSwitched();
  }, []);

  const visibleTabs = useMemo<TabBarItem[]>(
    () => [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.9} />,
      },
      {
        id: 'media' as TabId,
        label: 'Media',
        icon: <Music className="w-3.5 h-3.5" strokeWidth={1.9} />,
      },
      ...(settings.showPerformanceTab
        ? [
            {
              id: 'performance' as TabId,
              label: 'Performance',
              icon: <Activity className="w-3.5 h-3.5" strokeWidth={1.9} />,
            },
          ]
        : []),
      ...(settings.showAppsTab
        ? [
            {
              id: 'apps' as TabId,
              label: 'Apps',
              icon: <AppWindow className="w-3.5 h-3.5" strokeWidth={1.9} />,
            },
          ]
        : []),
      ...(settings.showWallpaperTab
        ? [
            {
              id: 'wallpaper' as TabId,
              label: 'Wallpaper',
              icon: <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.9} />,
            },
          ]
        : []),
      ...(settings.showWeatherTab
        ? [
            {
              id: 'weather' as TabId,
              label: 'Weather',
              icon: <CloudSun className="w-3.5 h-3.5" strokeWidth={1.9} />,
            },
          ]
        : []),
      ...(settings.showTerminalTab
        ? [
            {
              id: 'terminal' as TabId,
              label: 'Developer',
              icon: <TerminalIcon className="w-3.5 h-3.5" strokeWidth={1.9} />,
            },
          ]
        : []),
      ...(settings.showNetworkTab
        ? [
            {
              id: 'network' as TabId,
              label: 'Connect',
              icon: <Wifi className="w-3.5 h-3.5" strokeWidth={1.9} />,
            },
          ]
        : []),
      {
        id: 'power' as TabId,
        label: 'Power',
        icon: <PowerIcon className="w-3.5 h-3.5" strokeWidth={1.9} />,
      },
      {
        id: 'settings' as TabId,
        label: 'Settings',
        icon: <SettingsIcon className="w-3.5 h-3.5" strokeWidth={1.9} />,
      },
    ],
    [
      settings.showNetworkTab,
      settings.showPerformanceTab,
      settings.showAppsTab,
      settings.showWallpaperTab,
      settings.showWeatherTab,
      settings.showTerminalTab,
    ],
  );

  // If active tab is disabled in Settings while active, return to Dashboard.
  // (Keep Apps tab mounted while appPickerMode is active so picker does not abruptly close)
  useEffect(() => {
    const isVisible = visibleTabs.some((t) => t.id === activeTab);
    if (!isVisible && activeTab !== 'dashboard') {
      if (activeTab === 'apps' && appPickerMode) {
        return;
      }
      setActiveTab('dashboard');
    }
  }, [visibleTabs, activeTab, appPickerMode]);

  // Palette jumps ("View Synced Lyrics", "View Cores") only apply to that one visit; leaving the
  // tab restores the default sub-view so later plain visits do not reopen lyrics/details.
  useEffect(() => {
    if (activeTab !== 'media') setMediaSubView('main');
    if (activeTab !== 'performance') setPerformanceDetails(false);
  }, [activeTab]);

  const toastTimerRef = useRef<number | null>(null);
  const lastToastTimeRef = useRef<number>(0);
  const lastToastMsgRef = useRef<string>('');
  const escapeTimerRef = useRef<number | null>(null);
  const wallpaperStatusTimerRef = useRef<number | null>(null);

  const handleToastNotification = useCallback((msg: string) => {
    const now = Date.now();
    if (msg === lastToastMsgRef.current && now - lastToastTimeRef.current < 3000) {
      return;
    }
    if (now - lastToastTimeRef.current < 900) {
      return;
    }
    lastToastTimeRef.current = now;
    lastToastMsgRef.current = msg;

    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  // Per-monitor background color sampling for the Adaptive theme: captures whatever is actively
  // rendered on the current monitor (Wallpaper Engine, per-monitor wallpapers) with 0 idle drain.
  // Auto follows the Windows light/dark setting and must not be repainted from the desktop.
  useEffect(() => {
    if (!panelOpen || settings.themeMode !== 'adaptive') return;
    let active = true;
    void getDesktopMonitorThumbnail()
      .then((thumb) => {
        // A mode switch while the capture was in flight must not be overwritten by it.
        if (active && thumb?.data_url) {
          void applyThemeFromImageSrc(
            thumb.data_url,
            'adaptive',
            settings.customAccentColor,
            settings.trueOledMode,
          );
        }
      })
      .catch((error: unknown) => console.warn('Desktop thumbnail failed to load:', error));
    return () => {
      active = false;
    };
  }, [panelOpen, settings.themeMode, settings.customAccentColor, settings.trueOledMode]);
  useEffect(() => {
    return () => {
      for (const timerRef of [toastTimerRef, escapeTimerRef, wallpaperStatusTimerRef]) {
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      }
    };
  }, []);

  useEffect(() => {
    const onBridgeError = (event: Event) => {
      const detail = (event as CustomEvent<{ cmd?: string; message?: string }>).detail;
      const cmd = detail?.cmd || '';
      // Never spam user toast notifications for background polling operations
      if (
        cmd.startsWith('get_') ||
        cmd === 'tab_changed' ||
        cmd === 'set_resizing' ||
        cmd === 'set_dropdown_open'
      ) {
        return;
      }
      const action = cmd.replaceAll('_', ' ') || 'native action';
      const reason = detail?.message?.trim();
      handleToastNotification(`Canopy couldn't complete ${action}${reason ? `: ${reason}` : '.'}`);
    };
    window.addEventListener('canopy:bridge-error', onBridgeError);
    return () => window.removeEventListener('canopy:bridge-error', onBridgeError);
  }, [handleToastNotification]);

  // Handle native host notifications (e.g. reminders that fired when panel was closed)
  useEffect(() => {
    const onNotification = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; title?: string }>).detail;
      if (detail?.message) {
        handleToastNotification(detail.message);
      }
    };
    window.addEventListener('canopy:notification', onNotification);
    return () => window.removeEventListener('canopy:notification', onNotification);
  }, [handleToastNotification]);

  // Sync topHoverTrigger setting to native host
  useEffect(() => {
    setTopHoverTrigger(settings.topHoverTrigger).catch((error: unknown) =>
      console.warn('Top hover trigger sync failed:', error),
    );
  }, [settings.topHoverTrigger]);

  // 1s clock ticker — runs only while the panel is expanded and the document is visible.
  // Re-opening refetches immediately so the clock is never stale.
  useEffect(() => {
    if (!shellActive) return;
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [shellActive]);

  // Listen for native host open/close events ('canopy:set-open', 'caelestia:set-open',
  // 'toggle-dropdown') plus the Escape and Ctrl/Alt/Meta-` hotkeys.
  useEffect(() => {
    const onSetOpen = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      let nextOpen: boolean | null = null;
      if (typeof detail === 'boolean') {
        nextOpen = detail;
      } else if (
        detail &&
        typeof detail === 'object' &&
        'open' in detail &&
        typeof detail.open === 'boolean'
      ) {
        nextOpen = detail.open;
      }
      if (nextOpen === null) {
        return;
      }
      if (nextOpen) {
        // Every summon starts fresh: a half-finished Quick Launch pick from the previous visit
        // would otherwise leave the Apps tab stuck in picker mode.
        setAppPickerMode(false);
        setActiveTab('dashboard');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // The palette owns Escape while it is on screen.
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        // Drawers, confirmations and the hotkey recorder claim Escape with preventDefault(), and
        // their window listeners can run after this one: decide once dispatch has finished.
        if (escapeTimerRef.current !== null) {
          window.clearTimeout(escapeTimerRef.current);
        }
        escapeTimerRef.current = window.setTimeout(() => {
          escapeTimerRef.current = null;
          if (!e.defaultPrevented) {
            void setDropdownOpen(false);
          }
        }, 0);
      } else if (e.key === '`' && (e.ctrlKey || e.altKey || e.metaKey)) {
        e.preventDefault();
        void setDropdownOpen(!panelOpen);
      }
    };
    window.addEventListener('canopy:set-open', onSetOpen);
    window.addEventListener('toggle-dropdown', onSetOpen);
    window.addEventListener('caelestia:set-open', onSetOpen);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('canopy:set-open', onSetOpen);
      window.removeEventListener('toggle-dropdown', onSetOpen);
      window.removeEventListener('caelestia:set-open', onSetOpen);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [paletteOpen, panelOpen]);

  // Apply dynamic theme palette whenever wallpapers or settings.themeMode change
  const syncThemeWithActiveWallpaper = useCallback(
    async (entries: WallpaperEntry[], mode = settings.themeMode) => {
      // Fixed themes need no wallpaper; only 'adaptive' samples the active one.
      if (mode !== 'adaptive') {
        applyThemeModeFallback(
          mode,
          settings.glassOpacity,
          settings.glassBlurStrength,
          settings.customAccentColor,
          settings.trueOledMode,
        );
        return;
      }
      const activeEntry = entries.find((w) => w.active) || entries[0];
      if (activeEntry?.data_url) {
        await applyThemeFromImageSrc(
          activeEntry.data_url,
          mode,
          settings.customAccentColor,
          settings.trueOledMode,
        );
      } else {
        applyThemeModeFallback(
          'canopy',
          settings.glassOpacity,
          settings.glassBlurStrength,
          settings.customAccentColor,
          settings.trueOledMode,
        );
      }
    },
    [
      settings.themeMode,
      settings.glassOpacity,
      settings.glassBlurStrength,
      settings.customAccentColor,
      settings.trueOledMode,
    ],
  );
  useEffect(() => {
    void syncThemeWithActiveWallpaper(wallpapers, settings.themeMode);
  }, [settings.themeMode, wallpapers, syncThemeWithActiveWallpaper]);
  // Shells with a lightness lock emit this on unmount so 'adaptive' wallpaper colors restore cleanly.
  useEffect(() => {
    const handleRefreshTheme = () => {
      void syncThemeWithActiveWallpaper(wallpapers, settings.themeMode);
    };
    window.addEventListener('canopy:refresh-theme', handleRefreshTheme);
    return () => window.removeEventListener('canopy:refresh-theme', handleRefreshTheme);
  }, [settings.themeMode, wallpapers, syncThemeWithActiveWallpaper]);
  useEffect(() => {
    if (settings.themeMode === 'auto') {
      return initializeSystemThemeWatcher(() => {
        void syncThemeWithActiveWallpaper(wallpapers, 'auto');
      });
    }
    return undefined;
  }, [settings.themeMode, wallpapers, syncThemeWithActiveWallpaper]);

  // Poll system stats every 1500ms — only while the panel is open and visible; a fresh poll
  // fires on re-open. Identical snapshots keep their previous identity so React skips the render.
  useEffect(() => {
    if (!shellActive) return;
    let active = true;
    const pollStats = async () => {
      try {
        const res = await getSystemStats();
        if (!active) return;
        setStats((prev) => (samePayload(prev, res) ? prev : res));
      } catch {
        // Keep current snapshot
      }
    };

    void pollStats();
    const id = window.setInterval(pollStats, 1500);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [shellActive]);

  // Lock window after user transport actions so background poll never overwrites optimistic toggle
  const mediaActionLockUntilRef = useRef<number>(0);

  const delayMs = (ms: number): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<void>();
    window.setTimeout(resolve, ms);
    return promise;
  };

  // Poll media info every 800ms — only while the panel is open and visible; a fresh poll fires
  // on re-open. Identical snapshots keep their previous identity so React skips the render.
  useEffect(() => {
    if (!shellActive) return;
    let active = true;
    const pollMedia = async () => {
      if (Date.now() < mediaActionLockUntilRef.current) {
        return;
      }
      try {
        const info = await getMediaInfo();
        if (!active || Date.now() < mediaActionLockUntilRef.current) return;
        setMedia((prev) => (samePayload(prev, info) ? prev : info));
      } catch {
        // Keep current media state
      }
    };

    void pollMedia();
    const id = window.setInterval(pollMedia, 800);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [shellActive]);

  // One shared playhead for the whole panel: anchored on the host's reported position and advanced
  // locally between the 800 ms polls (see usePlaybackClock). The synced lyrics read the same clock.
  // Only Dashboard and Media draw the playhead; ticking on other tabs re-rendered the whole shell
  // 10x per second during playback for nothing. Host snapshots still re-anchor it everywhere.
  const mediaClock = usePlaybackClock(media, {
    enabled: shellActive && (!isClassic || activeTab === 'dashboard' || activeTab === 'media'),
    // The Classic dashboard only draws a progress ring, which eases over 300 ms by itself.
    tickMs: isClassic && activeTab === 'dashboard' ? 250 : undefined,
  });
  const scrubPosition = mediaClock.position;
  useReminderHostSync();
  // Wallpaper lists arrive as fresh arrays on every fetch; keep the old identity when the
  // contents are unchanged so the shell (and the theme sync) does not re-render for nothing.
  const applyWallpapers = useCallback((next: WallpaperEntry[]) => {
    setWallpapers((prev) => (samePayload(prev, next) ? prev : next));
  }, []);

  const refreshWallpapersList = useCallback(async () => {
    try {
      const list = await getWallpapers();
      applyWallpapers(list);
    } catch (error) {
      console.warn('Wallpapers failed to load:', error);
    }
  }, [applyWallpapers]);

  useEffect(() => {
    void refreshWallpapersList();
  }, [refreshWallpapersList]);

  // Re-read on every open: volume and brightness keys change them while Canopy is closed.
  useEffect(() => {
    if (!shellActive) return;
    let active = true;
    getMasterVolume()
      .then((level) => {
        if (active) setVolume(level);
      })
      .catch((error: unknown) => console.warn('Volume failed to load:', error));
    getBrightness()
      .then((level) => {
        if (!active) return;
        brightnessKnownRef.current = level !== null;
        setBrightnessState(level ?? 0);
      })
      .catch((error: unknown) => console.warn('Brightness failed to load:', error));
    return () => {
      active = false;
    };
  }, [shellActive]);

  // Microphone state (host-backed) — fetched while the slider is enabled and re-read on re-open.
  useEffect(() => {
    if (!settings.showMicSlider || !shellActive) return;
    let active = true;
    (async () => {
      try {
        const state = await getMicState();
        if (!active) return;
        setMicVolume(Math.max(0, Math.min(100, Math.round(state.volume))));
        setMicMuted(Boolean(state.muted));
      } catch (error) {
        console.warn('Microphone state failed to load:', error);
      }
    })();
    return () => {
      active = false;
    };
  }, [settings.showMicSlider, shellActive]);

  const handleMicLevelChange = useCallback(
    (level: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(level)));
      setMicVolume(clamped);
      if (clamped > 0 && micMuted) {
        setMicMuted(false);
        writeMicMute(false).catch((error: unknown) => {
          console.warn('Microphone unmute failed:', error);
          handleToastNotification("Canopy couldn't unmute the microphone.");
        });
      }
      writeMicVolume(clamped).catch((error: unknown) => {
        console.warn('Microphone volume failed:', error);
        handleToastNotification("Canopy couldn't set the microphone volume.");
      });
    },
    [micMuted, handleToastNotification],
  );

  const handleMicMuteToggle = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      writeMicMute(next).catch((error: unknown) => {
        console.warn('Microphone mute failed:', error);
        handleToastNotification("Canopy couldn't change the microphone mute.");
      });
      return next;
    });
  }, [handleToastNotification]);

  // Host-pushed volume / microphone changes keep the sliders in sync without polling.
  useEffect(() => {
    const onVolumeChanged = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      if (!detail || typeof detail !== 'object') return;
      if ('level' in detail && typeof detail.level === 'number' && !Number.isNaN(detail.level)) {
        setVolume(Math.max(0, Math.min(100, Math.round(detail.level))));
      }
      if ('muted' in detail && detail.muted === true) {
        setVolume(0);
      }
    };

    const onMicChanged = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      if (!detail || typeof detail !== 'object') return;
      if ('level' in detail && typeof detail.level === 'number' && !Number.isNaN(detail.level)) {
        setMicVolume(Math.max(0, Math.min(100, Math.round(detail.level))));
      }
      if ('muted' in detail && typeof detail.muted === 'boolean') {
        setMicMuted(detail.muted);
      }
    };

    window.addEventListener('volume-changed', onVolumeChanged);
    window.addEventListener('mic-changed', onMicChanged);
    return () => {
      window.removeEventListener('volume-changed', onVolumeChanged);
      window.removeEventListener('mic-changed', onMicChanged);
    };
  }, []);

  // The host cannot always register the configured global hotkey (another app may own it).
  useEffect(() => {
    const onHotkeyFailed = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      const hotkey =
        detail &&
        typeof detail === 'object' &&
        'hotkey' in detail &&
        typeof detail.hotkey === 'string'
          ? detail.hotkey
          : 'the configured hotkey';
      handleToastNotification(`Hotkey ${hotkey} is taken by another app`);
    };
    // SettingsContext stores the replacement; without a word the user only finds the old keys dead.
    const onHotkeyFallback = (e: Event) => {
      const detail = (e as CustomEvent<{ hotkey?: string; requested?: string }>).detail;
      if (!detail?.hotkey) return;
      handleToastNotification(
        `Hotkey ${detail.requested ?? ''} is taken by another app, using ${detail.hotkey}`,
      );
    };
    window.addEventListener('hotkey-failed', onHotkeyFailed);
    window.addEventListener('hotkey-fallback', onHotkeyFallback);
    return () => {
      window.removeEventListener('hotkey-failed', onHotkeyFailed);
      window.removeEventListener('hotkey-fallback', onHotkeyFallback);
    };
  }, [handleToastNotification]);

  // Synchronize top hover trigger when toggled from the notification tray context menu
  useEffect(() => {
    const onTopTriggerChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === 'boolean') {
        updateSettings({ topHoverTrigger: detail.enabled });
      }
    };
    window.addEventListener('top-hover-trigger-changed', onTopTriggerChanged);
    return () => window.removeEventListener('top-hover-trigger-changed', onTopTriggerChanged);
  }, [updateSettings]);
  // Battery chip: refreshed on panel open and whenever the host reports a change.
  useEffect(() => {
    if (!settings.showBatteryChip || !panelOpen) return;
    let active = true;
    const onBatteryChanged = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      if (
        !detail ||
        typeof detail !== 'object' ||
        !('has_battery' in detail) ||
        typeof detail.has_battery !== 'boolean'
      ) {
        return;
      }
      const next: BatteryStatus = {
        has_battery: detail.has_battery,
        percent: 'percent' in detail && typeof detail.percent === 'number' ? detail.percent : 0,
        charging: 'charging' in detail && detail.charging === true,
      };
      setBattery((prev) => (samePayload(prev, next) ? prev : next));
    };

    (async () => {
      try {
        const status = await getBatteryStatus();
        if (!active) return;
        setBattery((prev) => (samePayload(prev, status) ? prev : status));
      } catch (error) {
        console.warn('Battery status failed to load:', error);
      }
    })();

    window.addEventListener('battery-changed', onBatteryChanged);
    return () => {
      active = false;
      window.removeEventListener('battery-changed', onBatteryChanged);
    };
  }, [settings.showBatteryChip, panelOpen]);

  // Command palette: jump to any visible tab, open Settings, open the wallpaper folder, reload UI.
  const paletteCommands = useMemo<CommandPaletteItem[]>(() => {
    const tabCommands: CommandPaletteItem[] = visibleTabs.map((tab) => ({
      id: `tab:${tab.id}`,
      label: `Go to ${tab.label}`,
      hint: 'Tab',
      keywords: [tab.label],
      icon: tab.icon,
      run: () => selectTab(tab.id),
    }));
    const subViewCommands: CommandPaletteItem[] = [
      {
        id: 'subview:lyrics',
        label: 'View Synced Lyrics',
        hint: 'Media',
        icon: <Mic2 className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          setMediaSubView('lyrics');
          setActiveTab('media');
          void notifyTabSwitched();
        },
      },
      {
        id: 'subview:mixer',
        label: 'Open Volume Mixer',
        hint: 'Media',
        icon: <Sliders className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          setMediaSubView('mixer');
          setActiveTab('media');
          void notifyTabSwitched();
        },
      },
      {
        id: 'subview:cores',
        label: 'View Cores & System Details',
        hint: 'Performance',
        icon: <Cpu className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          setPerformanceDetails(true);
          setActiveTab('performance');
          void notifyTabSwitched();
        },
      },
    ];
    return [
      // Shells run their own navigation: tab commands would only change hidden classic state.
      ...(isClassic ? [...tabCommands, ...subViewCommands] : []),
      {
        id: 'action:wallpaper-folder',
        label: 'Open Wallpaper Folder',
        hint: 'Wallpaper',
        icon: <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void pickWallpaperFolder()
            .then((dir) => {
              if (dir) {
                void refreshWallpapersList();
              }
            })
            .catch((error: unknown) => {
              console.warn('Wallpaper folder pick failed:', error);
              handleToastNotification("Canopy couldn't open the wallpaper folder picker.");
            });
        },
      },
      ...UI_STYLE_IDS.filter((id) => id !== activeUiStyle).map((id) => ({
        id: `style:${id}`,
        label: `Switch to ${UI_STYLE_META[id].name}`,
        hint: UI_STYLE_META[id].underDevelopment ? UNDER_DEVELOPMENT_LABEL : 'Style',
        searchOnly: UI_STYLE_META[id].underDevelopment,
        keywords: [UI_STYLE_META[id].shortName, 'style', 'layout'],
        icon: <Layers className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => updateSettings({ uiStyle: id }),
      })),
      ...THEME_COMMANDS.filter(({ mode }) => mode !== settings.themeMode).map(
        ({ mode, label }) => ({
          id: `theme:${mode}`,
          label: `Use ${label}`,
          hint: 'Theme',
          keywords: [mode, 'theme', 'mode'],
          icon: <Palette className="w-3.5 h-3.5" strokeWidth={1.9} />,
          run: () => updateSettings({ themeMode: mode }),
        }),
      ),
      {
        id: 'action:awake',
        label: caffeineActive ? 'Let the PC Sleep Again' : 'Keep the PC Awake',
        hint: 'Toggle',
        keywords: ['awake', 'caffeine'],
        icon: <Coffee className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void toggleCaffeine()
            .then((state) => setCaffeineActive(state.enabled))
            .catch(logCommandFailure('keep awake'));
        },
      },
      {
        id: 'action:dnd',
        label: dndActive ? 'Turn Off Do Not Disturb' : 'Turn On Do Not Disturb',
        hint: 'Toggle',
        keywords: ['dnd', 'quiet', 'notifications'],
        icon: <BellOff className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void toggleDnd()
            .then((state) => setDndActive(state.enabled))
            .catch(logCommandFailure('do not disturb'));
        },
      },
      {
        id: 'action:snip',
        label: 'Take a Screen Snip',
        hint: 'Action',
        keywords: ['screenshot', 'capture'],
        icon: <Scissors className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void triggerScreenSnip().catch(logCommandFailure('screen snip'));
        },
      },
      {
        id: 'action:play-pause',
        label: 'Play or Pause Media',
        hint: 'Media',
        keywords: ['music', 'resume', 'stop'],
        icon: <Music className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void mediaPlayPause().catch(logCommandFailure('play or pause'));
        },
      },
      {
        id: 'action:next-track',
        label: 'Next Track',
        hint: 'Media',
        keywords: ['skip', 'music'],
        icon: <SkipForward className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void mediaNext().catch(logCommandFailure('next track'));
        },
      },
      {
        id: 'action:lock',
        label: 'Lock Workstation',
        hint: 'Power',
        sensitive: true,
        icon: <Lock className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void executePowerAction('lock').catch(logCommandFailure('lock'));
        },
      },
      {
        id: 'action:sleep',
        label: 'Sleep PC',
        hint: 'Power',
        sensitive: true,
        icon: <Moon className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void executePowerAction('sleep').catch(logCommandFailure('sleep'));
        },
      },
      {
        id: 'action:reload-ui',
        label: 'Reload Canopy UI',
        hint: 'Action',
        icon: <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.9} />,
        run: () => {
          void reloadUi().catch(() => window.location.reload());
        },
      },
      ...installedApps.map((app) => ({
        id: `app:${app.id || app.name}`,
        label: `Launch ${app.name}`,
        hint: app.category || 'App',
        keywords: [app.name],
        searchOnly: true,
        icon: <Play className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2} />,
        run: () => {
          void launchApp(app.path || app.name).catch(logCommandFailure(`launch ${app.name}`));
        },
      })),
    ];
  }, [
    visibleTabs,
    installedApps,
    refreshWallpapersList,
    handleToastNotification,
    isClassic,
    selectTab,
    activeUiStyle,
    settings.themeMode,
    updateSettings,
    caffeineActive,
    dndActive,
  ]);

  // Master Volume handler
  const handleVolumeChange = useCallback(async (newVol: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(newVol)));
    setVolume(clamped);
    try {
      await setMasterVolume(clamped);
    } catch {
      try {
        await setAudioVolume(clamped);
      } catch {
        // Reflected in local state
      }
    }
  }, []);

  // Brightness handler
  const handleBrightnessChange = useCallback(
    async (newBri: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(newBri)));
      setBrightnessState(clamped);
      if (!brightnessKnownRef.current) {
        brightnessKnownRef.current = true; // say it once per opening, not on every slider step
        handleToastNotification('This display may not let Canopy change its brightness');
      }
      try {
        await setBrightness(clamped);
      } catch (error) {
        console.warn('Brightness change failed:', error);
      }
    },
    [handleToastNotification],
  );

  // Typing a printable key while the panel is expanded summons the palette (` and Ctrl+P open it
  // empty, as the header search button advertises); collapsing the panel dismisses it.
  // Escape / Ctrl-` handling stays in the host-event listener above.
  useEffect(() => {
    if (!panelOpen || !hasGlobalPalette) {
      setPaletteOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPaletteQuery('');
        setPaletteOpen(true);
        return;
      }
      // Browser-style tab switching. The other styles already use bare digits for this.
      if (isClassic && !paletteOpen && e.ctrlKey && !e.altKey && !e.metaKey) {
        let target: TabId | undefined;
        if (/^[0-9]$/.test(e.key)) {
          target = visibleTabs[e.key === '0' ? 9 : Number(e.key) - 1]?.id;
        } else if (e.key === 'Tab') {
          const step = e.shiftKey ? -1 : 1;
          const from = visibleTabs.findIndex((tab) => tab.id === activeTab);
          target = visibleTabs[(from + step + visibleTabs.length) % visibleTabs.length]?.id;
        }
        if (target) {
          e.preventDefault();
          selectTab(target);
          return;
        }
      }
      // Type-to-open is classic only: the other shells use bare keys for their own shortcuts.
      if (!isClassic || e.ctrlKey || e.altKey || e.metaKey || e.key.length !== 1) return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(
          'input, textarea, select, button, a, [contenteditable="true"], [role="button"]',
        )
      ) {
        return;
      }
      e.preventDefault();
      setPaletteQuery(e.key === '`' ? '' : e.key);
      setPaletteOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panelOpen, hasGlobalPalette, isClassic, paletteOpen, visibleTabs, activeTab, selectTab]);

  // Weather fetch (reactive to settings.temperatureUnit and settings.weatherLocationMode).
  // Requests are numbered so a slow reply for an outdated unit/location never overwrites a newer one.
  const weatherRequestRef = useRef<number>(0);
  const refreshWeather = useCallback(async () => {
    const requestId = ++weatherRequestRef.current;
    setWeatherLoading(true);
    try {
      const data = await fetchWeather({
        unit: settings.temperatureUnit,
        locationMode: settings.weatherLocationMode,
        manualLatitude: settings.manualLatitude,
        manualLongitude: settings.manualLongitude,
        manualCityName: settings.manualCityName,
      });
      if (requestId === weatherRequestRef.current) {
        setWeather(data);
      }
    } catch {
      // Keep fallback weather
    } finally {
      if (requestId === weatherRequestRef.current) {
        setWeatherLoading(false);
      }
    }
  }, [
    settings.temperatureUnit,
    settings.weatherLocationMode,
    settings.manualLatitude,
    settings.manualLongitude,
    settings.manualCityName,
  ]);

  // The first load is immediate; later edits settle first — the manual city field updates
  // settings on every keystroke and each one used to fire a geocoding + forecast request.
  const weatherPrimedRef = useRef<boolean>(false);
  useEffect(() => {
    const delayMs = weatherPrimedRef.current ? 800 : 0;
    weatherPrimedRef.current = true;
    const kickoff = window.setTimeout(() => void refreshWeather(), delayMs);
    const id = window.setInterval(() => void refreshWeather(), 30 * 60 * 1000);
    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(id);
    };
  }, [refreshWeather]);

  // Media transport handlers
  const handlePlayPause = async () => {
    mediaActionLockUntilRef.current = Date.now() + 750;
    setMedia((prev) => ({ ...prev, is_playing: !prev.is_playing }));
    try {
      await mediaPlayPause();
      await delayMs(240);
      const updated = await getMediaInfo();
      if (updated) setMedia(updated);
    } catch {
      // Optimistic state kept
    }
  };

  const handleMediaControl = (action: 'play_pause' | 'prev' | 'next') => {
    if (action === 'play_pause') {
      void handlePlayPause();
    } else if (action === 'prev') {
      void handlePrev();
    } else if (action === 'next') {
      void handleNext();
    }
  };

  const handlePrev = async () => {
    mediaActionLockUntilRef.current = Date.now() + 750;
    mediaClock.seek(0);
    try {
      await mediaPrev();
      await delayMs(240);
      const updated = await getMediaInfo();
      if (updated) setMedia(updated);
    } catch {
      // Fallback
    }
  };

  const handleNext = async () => {
    mediaActionLockUntilRef.current = Date.now() + 750;
    mediaClock.seek(0);
    try {
      await mediaNext();
      await delayMs(240);
      const updated = await getMediaInfo();
      if (updated) setMedia(updated);
    } catch {
      // Fallback
    }
  };

  const handleSeek = async (seconds: number) => {
    // Without a known length every style's 0-1 slider would seek to the start.
    if (knownDuration(media.duration_secs) === 0) return;
    mediaActionLockUntilRef.current = Date.now() + 600;
    mediaClock.seek(seconds);
    setMedia((prev) => ({ ...prev, position_secs: seconds }));
    try {
      await mediaSeek(seconds);
    } catch {
      // Ignore
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    try {
      await selectMediaSession(sessionId);
      const updated = await getMediaInfo();
      if (updated) setMedia(updated);
    } catch {
      // Ignore
    }
  };

  // Wallpaper apply + immediate dynamic palette extraction
  const handleApplyWallpaper = async (entry: WallpaperEntry, imgEl?: HTMLImageElement | null) => {
    setWallpapers((prev) =>
      prev.map((wp) => ({
        ...wp,
        active: wp.path === entry.path,
      })),
    );
    setWallpaperStatus(`Applying ${entry.name}...`);

    if (imgEl?.complete && imgEl.naturalWidth > 0) {
      applyThemePalette(
        imgEl,
        settings.themeMode,
        settings.customAccentColor,
        settings.trueOledMode,
      );
    } else if (entry.data_url) {
      await applyThemeFromImageSrc(
        entry.data_url,
        settings.themeMode,
        settings.customAccentColor,
        settings.trueOledMode,
      );
    }

    let applied = false;
    try {
      applied = await setDesktopWallpaper(entry.path);
      setWallpaperStatus(
        applied
          ? `Applied "${entry.name}"`
          : `Couldn't apply "${entry.name}": Windows rejected the wallpaper.`,
      );
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : 'The Windows wallpaper service returned an error.';
      setWallpaperStatus(`Couldn't apply "${entry.name}": ${reason}`);
    }
    if (!applied) {
      // Drop the optimistic "active" badge: re-read which wallpaper Windows actually shows.
      void refreshWallpapersList();
    }
    // One status timer at a time, so an earlier apply cannot blank a newer apply's message.
    if (wallpaperStatusTimerRef.current !== null) {
      window.clearTimeout(wallpaperStatusTimerRef.current);
    }
    wallpaperStatusTimerRef.current = window.setTimeout(() => {
      wallpaperStatusTimerRef.current = null;
      setWallpaperStatus('');
    }, 2500);
  };

  const effectiveDuration = knownDuration(media.duration_secs);
  // The clock already keeps the playhead between 0 and the track length.
  const effectivePosition = scrubPosition;
  const tempUnit = settings.temperatureUnit === 'fahrenheit' ? '°F' : '°C';

  const topHoverTrigger = (
    <TopHoverTrigger
      visible={!panelOpen && Boolean(settings.topHoverTrigger) && !isWebViewHost()}
    />
  );
  const dropletNotification = (
    <DropletNotification message={toastMessage} onDismiss={() => setToastMessage(null)} />
  );
  const commandPalette = (
    <CommandPalette
      open={paletteOpen}
      onClose={() => setPaletteOpen(false)}
      commands={paletteCommands}
      onVolumeChange={handleVolumeChange}
      onBrightnessChange={handleBrightnessChange}
      initialQuery={paletteQuery}
    />
  );

  if (activeUiStyle !== 'classic') {
    const ShellComponent = STYLE_SHELLS[activeUiStyle];
    const shellProps: StyleShellProps = {
      stats,
      media,
      resolvedArtwork,
      isMusicPlaying,
      effectivePosition,
      effectiveDuration,
      volume,
      onVolumeChange: handleVolumeChange,
      micVolume,
      onMicLevelChange: handleMicLevelChange,
      micMuted,
      onMicMuteToggle: handleMicMuteToggle,
      brightness,
      onBrightnessChange: handleBrightnessChange,
      caffeineActive,
      setCaffeineActive,
      dndActive,
      setDndActive,
      battery,
      weather,
      currentTime: now,
      installedApps,
      onPlayPause: handlePlayPause,
      onPrev: handlePrev,
      onNext: handleNext,
      onSeek: handleSeek,
      onSelectSession: handleSelectSession,
      onNavigateTab: (tab) => {
        if (!isTabId(tab)) return;
        setActiveTab(tab);
        void notifyTabSwitched();
      },
      onToastNotification: handleToastNotification,
      onRefreshWeather: () => void refreshWeather(),
      weatherLoading,
    };

    return (
      <>
        <div
          className={`style-frame${settings.animationsEnabled ? '' : ' no-motion'}`}
          data-style={activeUiStyle}
        >
          <ShellBoundary key={activeUiStyle} title="This style hit a problem">
            <Suspense
              fallback={
                <div
                  className="w-full h-full"
                  style={{ background: 'var(--theme-bg, rgba(9, 14, 11, 0.92))' }}
                />
              }
            >
              <div key={activeUiStyle} className="w-full h-full style-shell-enter">
                <ShellComponent {...shellProps} />
              </div>
            </Suspense>
          </ShellBoundary>
        </div>
        {topHoverTrigger}
        {dropletNotification}
        {hasGlobalPalette && commandPalette}
      </>
    );
  }
  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-transparent select-none flex flex-col items-center${
        settings.animationsEnabled ? '' : ' no-motion'
      }`}
    >
      {/* Shared app-level overlays: rendered for both shell and classic branches */}
      {topHoverTrigger}
      {dropletNotification}

      {/* Main 850x430 Canopy Glassmorphism Dropdown Container — Always 100% visible inside window */}
      <div
        ref={classicShellRef}
        className="canopy-shell canopy-dropdown canopy-dropdown-open w-full h-full mt-0 rounded-t-none rounded-b-[24px] flex flex-col justify-between overflow-hidden"
      >
        {/* Top Centered Navigation Bar */}
        <header
          className="w-full shrink-0 flex items-center justify-between px-2.5 py-1.5 select-none relative"
          style={{ borderBottom: '1px solid var(--theme-border)' }}
        >
          {/* Left Wing: Battery (Default) or Search Button */}
          <div className="shrink-0 flex items-center justify-start pointer-events-auto min-w-[32px]">
            {settings.batteryPosition === 'left' &&
            settings.showBatteryChip &&
            battery?.has_battery ? (
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-mono flex items-center gap-1 shadow-sm select-none"
                style={{
                  background: 'var(--theme-card)',
                  border: '1px solid var(--theme-border)',
                  color: battery.charging ? 'var(--theme-accent)' : 'var(--theme-text-secondary)',
                }}
                title={
                  battery.charging
                    ? `Charging — ${Math.round(battery.percent)}%`
                    : `On battery — ${Math.round(battery.percent)}%`
                }
              >
                {battery.charging ? (
                  <BatteryCharging className="w-3 h-3 shrink-0" />
                ) : (
                  <Battery className="w-3 h-3 shrink-0" />
                )}
                <span>{Math.round(battery.percent)}%</span>
              </span>
            ) : settings.showHeaderSearch &&
              (settings.searchPosition ||
                (settings.batteryPosition === 'left' ? 'right' : 'left')) === 'left' ? (
              <button
                type="button"
                onClick={() => {
                  setPaletteQuery('');
                  setPaletteOpen(true);
                }}
                className="p-1.5 rounded-full text-xs transition-all duration-150 cursor-pointer flex items-center justify-center opacity-75 hover:opacity-100 shadow-sm"
                style={{
                  background: 'var(--theme-card)',
                  border: '1px solid var(--theme-border)',
                  color: 'var(--theme-accent)',
                }}
                title="Quick Search / Command Palette (` or Ctrl+P)"
                aria-label="Open command palette"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          <TabBar tabs={visibleTabs} activeTab={activeTab} onSelect={selectTab} />

          {/* Right Wing: Battery status (if on right) or Search Button (if battery is on left) */}
          <div className="shrink-0 flex items-center justify-end pointer-events-auto min-w-[32px]">
            {settings.batteryPosition === 'right' &&
            settings.showBatteryChip &&
            battery?.has_battery ? (
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-mono flex items-center gap-1 shadow-sm select-none"
                style={{
                  background: 'var(--theme-card)',
                  border: '1px solid var(--theme-border)',
                  color: battery.charging ? 'var(--theme-accent)' : 'var(--theme-text-secondary)',
                }}
                title={
                  battery.charging
                    ? `Charging — ${Math.round(battery.percent)}%`
                    : `On battery — ${Math.round(battery.percent)}%`
                }
              >
                {battery.charging ? (
                  <BatteryCharging className="w-3 h-3 shrink-0" />
                ) : (
                  <Battery className="w-3 h-3 shrink-0" />
                )}
                <span>{Math.round(battery.percent)}%</span>
              </span>
            ) : settings.showHeaderSearch &&
              (settings.searchPosition ||
                (settings.batteryPosition === 'left' ? 'right' : 'left')) === 'right' ? (
              <button
                type="button"
                onClick={() => {
                  setPaletteQuery('');
                  setPaletteOpen(true);
                }}
                className="p-1.5 rounded-full text-xs transition-all duration-150 cursor-pointer flex items-center justify-center opacity-75 hover:opacity-100 shadow-sm"
                style={{
                  background: 'var(--theme-card)',
                  border: '1px solid var(--theme-border)',
                  color: 'var(--theme-accent)',
                }}
                title="Quick Search / Command Palette (` or Ctrl+P)"
                aria-label="Open command palette"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </header>

        {/* Main Content Viewport (386px height) with Fade & Slide Tab Transition */}
        <main
          key={activeTab}
          className="canopy-tab-transition flex-1 px-2.5 py-2.5 overflow-hidden"
        >
          <Suspense fallback={null}>
            {/* ================================================================================= */}
            {/* TAB 1: DASHBOARD (4-Zone Bento Grid — Zero Inline Toggles, Zero Slider Overlap)    */}
            {/* ================================================================================= */}
            {activeTab === 'dashboard' && (
              <ErrorBoundary fallbackTitle="Dashboard">
                <DashboardView
                  stats={stats}
                  weather={weather}
                  currentTime={now}
                  battery={battery}
                  caffeineActive={caffeineActive}
                  setCaffeineActive={setCaffeineActive}
                  dndActive={dndActive}
                  setDndActive={setDndActive}
                  volume={volume}
                  onVolumeChange={handleVolumeChange}
                  brightness={brightness}
                  onBrightnessChange={handleBrightnessChange}
                  micVolume={micVolume}
                  onMicLevelChange={handleMicLevelChange}
                  micMuted={micMuted}
                  onMicMuteToggle={handleMicMuteToggle}
                  media={media}
                  resolvedArtwork={resolvedArtwork}
                  isMusicPlaying={isMusicPlaying}
                  effectivePosition={effectivePosition}
                  effectiveDuration={effectiveDuration}
                  onPlayPause={handlePlayPause}
                  onPrev={handlePrev}
                  onNext={handleNext}
                  onSeek={handleSeek}
                  onSelectSession={handleSelectSession}
                  onMediaControl={handleMediaControl}
                  onNavigateTab={(tab) => {
                    if (!isTabId(tab)) return;
                    setActiveTab(tab);
                    void notifyTabSwitched();
                  }}
                  onToastNotification={handleToastNotification}
                />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 2: MEDIA (Vinyl + Radial Visualizer | Transport or Lyrics | Mascot/GIF)       */}
            {/* ================================================================================= */}
            {activeTab === 'media' && (
              <ErrorBoundary fallbackTitle="Media Player">
                <MediaView
                  media={{
                    ...media,
                    artwork_url: resolvedArtwork,
                    position_secs: effectivePosition,
                    duration_secs: effectiveDuration,
                  }}
                  onPlayPause={handlePlayPause}
                  onPrev={handlePrev}
                  onNext={handleNext}
                  onSeek={handleSeek}
                  onSelectSession={handleSelectSession}
                  initialSubView={mediaSubView}
                />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB: CONNECT (Wi-Fi Networks, Bluetooth Devices, Hotspot, Power Saver, Casting)  */}
            {/* ================================================================================= */}
            {activeTab === 'network' && (
              <ErrorBoundary fallbackTitle="Connections Hub">
                <NetworkView stats={stats} onToastNotification={handleToastNotification} />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 3: PERFORMANCE (3 Concentric Gauges + Network Traffic + Expandable Drawer)    */}
            {/* ================================================================================= */}
            {activeTab === 'performance' && (
              <ErrorBoundary fallbackTitle="Performance">
                <PerformanceView stats={stats} initialDetailsOpen={performanceDetails} />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 4 (OPTIONAL): APPS (Searchable Installed Windows Applications & Shortcuts)    */}
            {/* ================================================================================= */}
            {activeTab === 'apps' && (settings.showAppsTab || appPickerMode) && (
              <ErrorBoundary fallbackTitle="Apps View">
                <AppsView
                  isPickerMode={appPickerMode}
                  onPickApp={(app) => {
                    const current = settings.pinnedApps || [];
                    const currentCustom = settings.customApps || {};

                    if (current.includes(app.id)) {
                      handleToastNotification(`${app.name} is already in Quick Launch!`);
                      setAppPickerMode(false);
                      setActiveTab('settings');
                      return;
                    }

                    const { slots, replacedId } = placeInQuickLaunch(current, app.id);
                    if (replacedId) {
                      const replacedLabel = currentCustom[replacedId]?.label || replacedId;
                      handleToastNotification(`Added ${app.name} (replaced ${replacedLabel})!`);
                    } else {
                      handleToastNotification(`Added ${app.name} to Dashboard Quick Launch!`);
                    }

                    updateSettings({
                      pinnedApps: slots,
                      customApps: {
                        ...currentCustom,
                        [app.id]: { label: app.name, path: app.path },
                      },
                    });
                    setAppPickerMode(false);
                    setActiveTab('settings');
                  }}
                  onPinApp={(app) => {
                    const current = settings.pinnedApps || [];
                    const currentCustom = settings.customApps || {};

                    if (current.includes(app.id)) {
                      handleToastNotification(`${app.name} is already pinned!`);
                      return;
                    }

                    const { slots, replacedId } = placeInQuickLaunch(current, app.id);
                    if (replacedId) {
                      const replacedLabel = currentCustom[replacedId]?.label || replacedId;
                      handleToastNotification(`Pinned ${app.name} (replaced ${replacedLabel})!`);
                    } else {
                      handleToastNotification(`Pinned ${app.name} to Dashboard Quick Launch!`);
                    }

                    updateSettings({
                      pinnedApps: slots,
                      customApps: {
                        ...currentCustom,
                        [app.id]: { label: app.name, path: app.path },
                      },
                    });
                  }}
                  onCancelPicker={() => {
                    setAppPickerMode(false);
                    setActiveTab('settings');
                  }}
                  onAppLaunched={() => void setDropdownOpen(false)}
                />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 5: WALLPAPER (Featured Active Wallpaper Showcase + Horizontal Carousel)       */}
            {/* ================================================================================= */}
            {activeTab === 'wallpaper' && (
              <ErrorBoundary fallbackTitle="Wallpapers">
                <WallpaperView
                  wallpapers={wallpapers}
                  onApplyWallpaper={handleApplyWallpaper}
                  onRefreshWallpapers={refreshWallpapersList}
                  onNavigateToSettings={() => setActiveTab('settings')}
                  onDirectoryChanged={(_newDir, entries) => {
                    if (entries && entries.length > 0) {
                      setWallpapers(entries);
                    } else {
                      refreshWallpapersList();
                    }
                  }}
                  statusText={wallpaperStatus}
                  onToastNotification={handleToastNotification}
                />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 6: WEATHER (Balanced Left Cohesive Card + Right Hourly & Extended Outlook)    */}
            {/* ================================================================================= */}
            {activeTab === 'weather' && (
              <ErrorBoundary fallbackTitle="Weather">
                <WeatherView
                  weather={weather}
                  tempUnit={tempUnit}
                  weatherLoading={weatherLoading}
                  onRefreshWeather={refreshWeather}
                  locationMode={settings.weatherLocationMode}
                />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 7: TERMINAL (Interactive Canopy PowerShell Console)                           */}
            {/* ================================================================================= */}
            {activeTab === 'terminal' && (
              <ErrorBoundary fallbackTitle="Developer Console">
                <TerminalView stats={stats} />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 8: POWER (Sleep, Restart, Shut Down, Lock, Sign Out, Hibernate)               */}
            {/* ================================================================================= */}
            {activeTab === 'power' && (
              <ErrorBoundary fallbackTitle="Power">
                <PowerView
                  stats={stats}
                  onActionTriggered={(act) => {
                    if (act !== 'lock') {
                      void setDropdownOpen(false);
                    }
                  }}
                />
              </ErrorBoundary>
            )}

            {/* ================================================================================= */}
            {/* TAB 8: SETTINGS (Global Settings Engine & Bento Configuration Cards)              */}
            {/* ================================================================================= */}
            {activeTab === 'settings' && (
              <ErrorBoundary fallbackTitle="Settings">
                <SettingsView
                  onDirectoryChanged={(_newDir, entries) => {
                    if (entries && entries.length > 0) {
                      setWallpapers(entries);
                    } else {
                      refreshWallpapersList();
                    }
                  }}
                  onThemeChanged={() => {
                    void syncThemeWithActiveWallpaper(wallpapers, settings.themeMode);
                  }}
                  onStartAddQuickLaunch={() => {
                    setAppPickerMode(true);
                    setActiveTab('apps');
                  }}
                />
              </ErrorBoundary>
            )}
          </Suspense>
        </main>
      </div>

      {commandPalette}
    </div>
  );
};

export const App: React.FC = () => (
  <SettingsProvider>
    <ShellBoundary title="Canopy hit a problem">
      <CanopyShellContent />
    </ShellBoundary>
  </SettingsProvider>
);

export default App;
