import type React from 'react';
import {
  type CSSProperties,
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
  type BatteryStatus,
  type InstalledAppItem,
  type MediaInfo,
  type SystemStats,
  setDropdownOpen,
} from '../../../services/hostBridge';
import type { WeatherData } from '../../../services/weather';
import { useMotionEnabled } from '../motion';
import { useThemeLightnessLock } from '../useThemeLightnessLock';
import './aurora.css';
import './aurora-extra.css';
import { buildTheme, CANOPY_PALETTE, clamp, type ThemeMode, themeVars } from './color';
import type { AuroraEngine } from './engine';
import { useWallpapers } from './hooks';
import { IconSprite } from './icons';
import { useAuroraPrefs } from './prefs';
import { Rail, TABS } from './Rail';
import { EngineContext, type ValueStore } from './runtime';
import type { AuroraHandlers, TabId } from './shared';
import { useImagePalette } from './useArtPalette';
import { useLyrics } from './useLyrics';
import { Apps } from './views/Apps';
import { Connect } from './views/Connect';
import { Dashboard } from './views/Dashboard';
import { type MediaPanel, MediaView } from './views/Media';
import { Performance } from './views/Performance';
import { Power } from './views/Power';
import { SettingsScene } from './views/Settings';
import { Terminal } from './views/Terminal';
import { Wallpaper } from './views/Wallpaper';
import { Weather } from './views/Weather';

export interface AuroraRootProps {
  engine: AuroraEngine;
  handlers: AuroraHandlers;
  /** Playhead seconds; subscribed to only by the components that draw it. */
  position: ValueStore<number>;
  stats: SystemStats;
  media: MediaInfo;
  artwork: string | null;
  playing: boolean;
  duration: number;
  volume: number;
  micVolume: number;
  micMuted: boolean;
  brightness: number;
  caffeineActive: boolean;
  dndActive: boolean;
  battery: BatteryStatus | null;
  weather: WeatherData;
  now: Date;
  apps: InstalledAppItem[];
  onRefreshWeather: () => void;
  weatherLoading: boolean;
}

const LEAVE_MS = 450;
const TOAST_MS = 1800;

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.matches('input, textarea, select') || target.isContentEditable)
  );
}

const AuroraRootImpl: React.FC<AuroraRootProps> = (props) => {
  const { engine, handlers, position, media, artwork, playing, duration, now } = props;
  const { settings } = useSettings();
  const [prefs, setPrefs] = useAuroraPrefs();
  const open = usePanelOpen();

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  /* ── navigation ─────────────────────────────────────────────── */
  const [tab, setTab] = useState<TabId>('dashboard');
  const [leaving, setLeaving] = useState<TabId | null>(null);
  const [panel, setPanel] = useState<MediaPanel>('lyrics');
  const tabRef = useRef<TabId>('dashboard');
  const leaveTimer = useRef<number | null>(null);

  const hidden = useMemo(() => {
    const h = new Set<TabId>();
    if (settings.showMediaTab === false) h.add('media');
    if (settings.showPerformanceTab === false) h.add('performance');
    if (settings.showAppsTab === false) h.add('apps');
    if (settings.showWallpaperTab === false) h.add('wallpaper');
    if (settings.showWeatherTab === false) h.add('weather');
    if (settings.showNetworkTab === false) h.add('connect');
    if (settings.showPowerTab === false) h.add('power');
    if (!settings.showTerminalTab) h.add('terminal');
    return h;
  }, [
    settings.showMediaTab,
    settings.showPerformanceTab,
    settings.showAppsTab,
    settings.showWallpaperTab,
    settings.showWeatherTab,
    settings.showNetworkTab,
    settings.showPowerTab,
    settings.showTerminalTab,
  ]);
  const hiddenRef = useRef(hidden);
  useLayoutEffect(() => {
    hiddenRef.current = hidden;
  });

  const go = useCallback((next: TabId) => {
    if (hiddenRef.current.has(next) || next === tabRef.current) return;
    const prev = tabRef.current;
    tabRef.current = next;
    setLeaving(prev);
    setTab(next);
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = null;
      setLeaving(null);
    }, LEAVE_MS);
  }, []);

  /* ── toast ──────────────────────────────────────────────────── */
  const [toastText, setToastText] = useState('');
  const [toastShown, setToastShown] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const toast = useCallback((message: string) => {
    setToastText(message);
    setToastShown(true);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastShown(false), TOAST_MS);
  }, []);

  const focusTimer = useRef<number | null>(null);
  const focusSearch = useCallback(() => {
    if (focusTimer.current !== null) window.clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(() => searchRef.current?.focus(), 60);
  }, []);

  useEffect(
    () => () => {
      for (const t of [leaveTimer, toastTimer, focusTimer]) {
        if (t.current !== null) window.clearTimeout(t.current);
      }
    },
    [],
  );

  /* ── theme: palette from art / wallpaper / brand, contrast-checked ── */
  const [wallpapers, reloadWallpapers] = useWallpapers(
    prefs.tint === 'wallpaper' || tab === 'wallpaper',
  );
  const artPalette = useImagePalette(prefs.tint === 'art' ? artwork : null);
  const wallpaperUrl = wallpapers.find((w) => w.active)?.data_url ?? null;
  const wallPalette = useImagePalette(prefs.tint === 'wallpaper' ? wallpaperUrl : null);
  let palette = CANOPY_PALETTE;
  if (prefs.tint === 'art') palette = artPalette;
  else if (prefs.tint === 'wallpaper') palette = wallPalette;

  const hour = now.getHours();
  let mode: ThemeMode = 'dark';
  if (prefs.mode === 'light') mode = 'light';
  else if (prefs.mode === 'auto') mode = hour >= 7 && hour < 19 ? 'light' : 'dark';
  // Keep document theme tokens aligned with Aurora's light/dark mode so embedded Settings stays legible.
  useThemeLightnessLock(mode === 'light');

  // Mirror app-level Light / Dark theme changes into Aurora so switching themes feels unified.
  const prevAppThemeRef = useRef(settings.themeMode);
  useEffect(() => {
    if (prevAppThemeRef.current === settings.themeMode) return;
    prevAppThemeRef.current = settings.themeMode;
    if (settings.themeMode === 'light') setPrefs({ mode: 'light' });
    else if (settings.themeMode === 'dark' || settings.themeMode === 'canopy') {
      setPrefs({ mode: 'dark' });
    } else if (settings.themeMode === 'auto') {
      setPrefs({ mode: 'auto' });
    }
  }, [settings.themeMode, setPrefs]);

  const theme = useMemo(() => buildTheme(palette, mode, prefs.vib), [palette, mode, prefs.vib]);
  const darkTheme = useMemo(
    () => (mode === 'dark' ? theme : buildTheme(palette, 'dark', prefs.vib)),
    [palette, mode, prefs.vib, theme],
  );

  const motion = useMotionEnabled(settings.animationsEnabled);
  // Engine settings first, so the very first theme snaps instead of fading from the defaults.
  useLayoutEffect(() => {
    engine.playing = playing;
    engine.speed = prefs.speed;
    engine.animate = motion;
    engine.parallax = prefs.parallax;
    engine.viz = settings.visualizerSensitivity;
  }, [engine, playing, prefs.speed, prefs.parallax, motion, settings.visualizerSensitivity]);

  const firstTheme = useRef(true);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    for (const [name, value] of Object.entries(themeVars(theme, darkTheme))) {
      el.style.setProperty(name, value);
    }
    engine.setTheme(theme, firstTheme.current);
    firstTheme.current = false;
  }, [theme, darkTheme, engine]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return undefined;
    return engine.attach(canvas, root);
  }, [engine]);

  /* ── panel open / close ─────────────────────────────────────── */
  const prevOpen = useRef<boolean | null>(null);
  useEffect(() => {
    engine.setActive(open);
    const was = prevOpen.current;
    prevOpen.current = open;
    if (!open || was === true) return;
    if (was === false) go('dashboard');
    if (motion) {
      rootRef.current?.animate(
        [
          { transform: 'translateY(-46px) scale(.985)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 1000, easing: 'cubic-bezier(.22,1,.36,1)' },
      );
    }
  }, [open, engine, go, motion]);

  /* ── lyrics ─────────────────────────────────────────────────── */
  const lyrics = useLyrics(
    media.title,
    media.artist,
    duration,
    tab === 'media' || leaving === 'media',
  );

  /* ── keyboard ───────────────────────────────────────────────── */
  const snapshot = {
    open,
    mode,
    volume: props.volume,
    duration,
    handlers,
    position,
    go,
    focusSearch,
  };
  const live = useRef(snapshot);
  useLayoutEffect(() => {
    live.current = snapshot;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = live.current;
      if (!s.open) return;
      if (isTyping(e.target)) {
        // Typing owns every key; Escape only leaves the field instead of closing the panel.
        if (e.key === 'Escape' && e.target instanceof HTMLElement) {
          e.target.blur();
          e.stopPropagation();
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          s.go('apps');
          s.focusSearch();
        }
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      const onControl = target?.closest(
        'button, a, [role="button"], [role="switch"], [role="tab"]',
      );
      const onSlider = target?.closest('[role="slider"]');
      const k = e.key;
      const K = k.toLowerCase();
      const seek = (delta: number) => {
        const next = clamp(s.position.get() + delta, 0, Math.max(0, s.duration - 1));
        s.handlers.onSeek(next);
      };

      if (/^[0-9]$/.test(k)) {
        e.preventDefault();
        const next = k === '0' ? TABS[TABS.length - 1] : TABS[Number(k) - 1];
        if (next) s.go(next.id);
      } else if (k === ' ') {
        if (onControl || onSlider) return;
        e.preventDefault();
        s.handlers.onPlayPause();
      } else if (K === 'n' || (k === 'ArrowRight' && e.shiftKey)) {
        e.preventDefault();
        s.handlers.onNext();
      } else if (K === 'p' || (k === 'ArrowLeft' && e.shiftKey)) {
        e.preventDefault();
        s.handlers.onPrev();
      } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
        if (onSlider) return;
        e.preventDefault();
        seek(k === 'ArrowRight' ? 5 : -5);
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        if (onSlider) return;
        e.preventDefault();
        s.handlers.onVolumeChange(clamp(s.volume + (k === 'ArrowUp' ? 5 : -5), 0, 100));
      } else if (K === 't') {
        e.preventDefault();
        setPrefs({ mode: s.mode === 'dark' ? 'light' : 'dark' });
      } else if (K === 'l') {
        e.preventDefault();
        s.go('media');
        setPanel('lyrics');
      } else if (k === '/') {
        e.preventDefault();
        s.go('apps');
        s.focusSearch();
      } else if (K === 'h' || k === '`') {
        e.preventDefault();
        void setDropdownOpen(false);
      }
    };
    // Capture phase: runs before the app's own "type to search" handler, which skips handled keys.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [setPrefs]);

  const onRootClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    const button = target.closest('button');
    // Keep Space/arrow shortcuts global after a click, except inside the embedded Settings.
    if (button && !button.closest('.au-s-host')) button.blur();
  };

  /* ── views ──────────────────────────────────────────────────── */
  const renderView = (id: TabId): React.ReactNode => {
    switch (id) {
      case 'dashboard':
        return (
          <Dashboard
            stats={props.stats}
            media={media}
            artwork={artwork}
            playing={playing}
            volume={props.volume}
            micVolume={props.micVolume}
            micMuted={props.micMuted}
            battery={props.battery}
            apps={props.apps}
            weather={props.weather}
            now={now}
            duration={duration}
            caffeineActive={props.caffeineActive}
            dndActive={props.dndActive}
            handlers={handlers}
            position={position}
            go={go}
            toast={toast}
          />
        );
      case 'media':
        return (
          <MediaView
            media={media}
            artwork={artwork}
            playing={playing}
            duration={duration}
            position={position}
            handlers={handlers}
            lyrics={lyrics}
            panel={panel}
            onPanel={setPanel}
            volume={props.volume}
            micVolume={props.micVolume}
            micMuted={props.micMuted}
            brightness={props.brightness}
            toast={toast}
          />
        );
      case 'performance':
        return <Performance stats={props.stats} />;
      case 'apps':
        return <Apps apps={props.apps} searchRef={searchRef} toast={toast} />;
      case 'wallpaper':
        return (
          <Wallpaper
            wallpapers={wallpapers}
            reload={reloadWallpapers}
            toast={toast}
            tint={prefs.tint}
            onTint={(tint) => setPrefs({ tint })}
          />
        );
      case 'weather':
        return (
          <Weather
            weather={props.weather}
            onRefresh={props.onRefreshWeather}
            loading={props.weatherLoading}
          />
        );
      case 'connect':
        return <Connect toast={toast} />;
      case 'power':
        return <Power stats={props.stats} battery={props.battery} toast={toast} />;
      case 'terminal':
        return <Terminal />;
      case 'settings':
        return <SettingsScene prefs={prefs} onPrefs={setPrefs} theme={theme} />;
    }
  };

  const rootStyle = {
    '--au-grain': prefs.grain,
    '--au-lyric-blur': prefs.lyricBlur,
  } as CSSProperties;

  return (
    <EngineContext.Provider value={engine}>
      <div
        ref={rootRef}
        className={`cs-aurora${motion ? '' : ' no-motion'}`}
        data-theme={mode}
        style={rootStyle}
        onClick={onRootClick}
      >
        <IconSprite />
        <canvas
          ref={canvasRef}
          className="au-canvas"
          width={256}
          height={136}
          aria-hidden="true"
          tabIndex={-1}
        />
        <div className="au-shade" />
        <div className="au-grain" />
        <div className="au-sheen" />

        <Rail
          tab={tab}
          hidden={hidden}
          dark={mode === 'dark'}
          onTab={go}
          onTheme={() => setPrefs({ mode: mode === 'dark' ? 'light' : 'dark' })}
          onLogo={() => toast('Capi: all systems calm')}
        />

        <main className="au-views">
          {TABS.map((t) =>
            t.id === tab || t.id === leaving ? (
              <section
                key={t.id}
                className={`au-view${t.id === tab ? ' active' : ''}`}
                aria-hidden={t.id !== tab}
                {...(t.id !== tab ? ({ inert: '' } as object) : {})}
              >
                {renderView(t.id)}
              </section>
            ) : null,
          )}
        </main>

        <div className={`au-toast${toastShown ? ' show' : ''}`} role="status" aria-live="polite">
          {toastText}
        </div>
      </div>
    </EngineContext.Provider>
  );
};

export const AuroraRoot = memo(AuroraRootImpl);
