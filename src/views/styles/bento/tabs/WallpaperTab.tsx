import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  type DesktopWallpaperState,
  getDesktopWallpaperState,
  getWallpapers,
  pickWallpaperFolder,
  setDesktopWallpaper,
  setDesktopWallpaperState,
  setMonitorWallpaper,
  setWallpaperDirectory,
  type WallpaperEntry,
} from '../../../../services/hostBridge';
import { applyThemeFromImageSrc } from '../../../../services/palette';
import { hueOf } from '../format';
import { Icon } from '../icons';
import { useToast } from '../toast';
import type { CssVars } from '../types';
import { Chip, Switch } from '../ui';

const INTERVALS: ReadonlyArray<readonly [number, string]> = [
  [1, '1 minute'],
  [5, '5 minutes'],
  [10, '10 minutes'],
  [15, '15 minutes'],
  [30, '30 minutes'],
  [60, '1 hour'],
  [120, '2 hours'],
  [360, '6 hours'],
  [720, '12 hours'],
  [1440, '24 hours'],
];

function fallbackBackground(name: string): string {
  const h = hueOf(name);
  return `radial-gradient(90% 70% at 20% 20%, hsl(${h} 55% 45%), transparent 60%), radial-gradient(80% 80% at 85% 80%, hsl(${(h + 60) % 360} 55% 40%), transparent 60%), linear-gradient(160deg, hsl(${h} 40% 12%), hsl(${h} 35% 22%))`;
}

const ALL = 'all';

export function WallpaperTab() {
  const { settings, updateSettings } = useSettings();
  const toast = useToast();
  const [list, setList] = useState<WallpaperEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [options, setOptions] = useState(false);
  const [rescanning, setRescanning] = useState(false);
  const [host, setHost] = useState<DesktopWallpaperState | null>(null);
  const [target, setTarget] = useState(ALL);

  const favorites = settings.wallpaperFavorites ?? [];

  const refresh = useCallback(async () => {
    try {
      setList(await getWallpapers());
    } catch (error) {
      console.warn('[bento] wallpapers unavailable', error);
      toast('Could not read the wallpaper folder', { icon: 'x' });
    } finally {
      setLoaded(true);
    }
  }, [toast]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once when the tab opens
  useEffect(() => {
    void refresh();
  }, []);

  // The host owns the live slideshow, so mirror its real state instead of a stale stored copy.
  useEffect(() => {
    let alive = true;
    getDesktopWallpaperState()
      .then((state) => {
        if (!alive) return;
        setHost(state);
        updateSettings({
          wallpaperSlideshowEnabled: state.slideshow_enabled,
          wallpaperSlideshowMinutes: state.slideshow_minutes,
        });
      })
      .catch((error: unknown) => console.warn('[bento] wallpaper state unavailable', error));
    return () => {
      alive = false;
    };
  }, [updateSettings]);

  const perMonitor = settings.wallpaperPerMonitor && host?.per_monitor_supported === true;
  const monitors = host?.monitors ?? [];

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = list.filter((w) => w.name.toLowerCase().includes(needle));
    if (favOnly) return matching.filter((w) => favorites.includes(w.path));
    return [...matching].sort(
      (a, b) => Number(favorites.includes(b.path)) - Number(favorites.includes(a.path)),
    );
  }, [list, query, favOnly, favorites]);

  const apply = async (entry: WallpaperEntry) => {
    const monitor =
      perMonitor && target !== ALL ? monitors.find((m) => m.id === target) : undefined;
    if (!monitor) setList((items) => items.map((w) => ({ ...w, active: w.path === entry.path })));
    try {
      if (monitor) {
        await setMonitorWallpaper(monitor.id, entry.path);
        setHost((state) =>
          state
            ? {
                ...state,
                monitors: state.monitors.map((m) =>
                  m.id === monitor.id ? { ...m, path: entry.path } : m,
                ),
              }
            : state,
        );
      } else {
        if (!(await setDesktopWallpaper(entry.path))) throw new Error('Wallpaper was not applied');
        updateSettings({ activeWallpaperPath: entry.path });
      }
      toast(monitor ? `${monitor.label} · ${entry.name}` : `Wallpaper · ${entry.name}`, {
        icon: 'image',
        ms: 1800,
      });
      if (entry.data_url) {
        void applyThemeFromImageSrc(
          entry.data_url,
          settings.themeMode,
          settings.customAccentColor,
          settings.trueOledMode,
        );
      }
    } catch (error) {
      console.warn('[bento] could not apply wallpaper', error);
      toast('Could not apply that wallpaper', { icon: 'x' });
      await refresh();
    }
  };

  const chooseFolder = async () => {
    try {
      const folder = await pickWallpaperFolder(settings.wallpaperDirectory);
      if (!folder) return;
      const entries = await setWallpaperDirectory(folder);
      updateSettings({ wallpaperDirectory: folder });
      setList(entries);
      setLoaded(true);
    } catch (error) {
      console.warn('[bento] wallpaper folder change failed', error);
      toast('Could not open that folder', { icon: 'x' });
    }
  };

  const rescan = async () => {
    setRescanning(true);
    await refresh();
    setRescanning(false);
  };

  const toggleFavorite = (path: string) =>
    updateSettings({
      wallpaperFavorites: favorites.includes(path)
        ? favorites.filter((p) => p !== path)
        : [...favorites, path],
    });

  const pushSlideshow = (next: { enabled: boolean; minutes: number; shuffle: boolean }) => {
    setDesktopWallpaperState({
      slideshow_enabled: next.enabled,
      slideshow_minutes: next.minutes,
      shuffle: next.shuffle,
    }).catch((error: unknown) => {
      console.warn('[bento] slideshow update failed', error);
      toast('Could not update the slideshow', { icon: 'x' });
    });
  };

  const slideshow = settings.wallpaperSlideshowEnabled;
  const minutes = settings.wallpaperSlideshowMinutes;
  const shuffle = Boolean(settings.wallpaperShuffle);

  if (loaded && list.length === 0) {
    const hue: CssVars = { '--h': 112 };
    return (
      <div className="card wall-empty" style={hue}>
        <Icon name="image" />
        <b>No wallpapers found</b>
        <small>Pick a folder of images to browse and apply them from here.</small>
        <button type="button" className="btn pri" onClick={() => void chooseFolder()}>
          <Icon name="folder" />
          Choose folder
        </button>
      </div>
    );
  }

  return (
    <div className="wl">
      <div className="wl-bar">
        <label className="search">
          <Icon name="search" />
          <input
            value={query}
            placeholder="Search wallpapers…"
            autoComplete="off"
            aria-label="Search wallpapers"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <Chip>{visible.length}</Chip>
        <button
          type="button"
          className={favOnly ? 'btn sq on' : 'btn sq'}
          aria-pressed={favOnly}
          title={favOnly ? 'Showing favorites only' : 'Show favorites only'}
          aria-label="Show favorites only"
          onClick={() => setFavOnly((v) => !v)}
        >
          <Icon name="heart" />
        </button>
        <button
          type="button"
          className="btn"
          title="Change wallpaper folder"
          onClick={() => void chooseFolder()}
        >
          <Icon name="folder" />
          Folder
        </button>
        <button
          type="button"
          className="btn sq"
          title="Rescan wallpapers"
          aria-label="Rescan wallpapers"
          disabled={rescanning}
          onClick={() => void rescan()}
        >
          <Icon name="refresh" />
        </button>
        <button
          type="button"
          className={options ? 'btn sq on' : 'btn sq'}
          aria-pressed={options}
          aria-expanded={options}
          title="Slideshow & displays"
          aria-label="Slideshow and displays"
          onClick={() => setOptions((v) => !v)}
        >
          <Icon name="sliders" />
        </button>
      </div>
      {options ? (
        <div className="wl-opts">
          <span className="wl-o">
            Slideshow
            <Switch
              label="Wallpaper slideshow"
              on={slideshow}
              onChange={(enabled) => {
                updateSettings({ wallpaperSlideshowEnabled: enabled });
                pushSlideshow({ enabled, minutes, shuffle });
              }}
            />
          </span>
          <select
            className="inp sel"
            aria-label="Slideshow interval"
            disabled={!slideshow}
            value={minutes}
            onChange={(e) => {
              const next = Number(e.target.value);
              updateSettings({ wallpaperSlideshowMinutes: next });
              pushSlideshow({ enabled: slideshow, minutes: next, shuffle });
            }}
          >
            {INTERVALS.some(([m]) => m === minutes) ? null : (
              <option value={minutes}>{`${minutes} minutes`}</option>
            )}
            {INTERVALS.map(([m, label]) => (
              <option key={m} value={m}>
                {label}
              </option>
            ))}
          </select>
          <span className="wl-o">
            Shuffle
            <Switch
              label="Shuffle wallpapers"
              on={shuffle}
              onChange={(next) => {
                updateSettings({ wallpaperShuffle: next });
                pushSlideshow({ enabled: slideshow, minutes, shuffle: next });
              }}
            />
          </span>
          <span className="wl-o">
            Per display
            <Switch
              label="Per-monitor wallpapers"
              on={settings.wallpaperPerMonitor}
              onChange={(next) => {
                updateSettings({ wallpaperPerMonitor: next });
                if (!next) setTarget(ALL);
              }}
            />
          </span>
          {settings.wallpaperPerMonitor && host?.per_monitor_supported !== true ? (
            <small className="wl-n">This PC reports a single display.</small>
          ) : null}
          {perMonitor ? (
            <span className="wl-t" role="group" aria-label="Apply to display">
              {[{ id: ALL, label: 'All' }, ...monitors].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={target === m.id ? 'cat on' : 'cat'}
                  aria-pressed={target === m.id}
                  onClick={() => setTarget(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="walls scroll">
        {loaded && visible.length === 0 ? (
          <div className="empty">
            {favOnly && query === '' ? 'No favorites yet — tap a heart.' : 'No wallpapers match.'}
          </div>
        ) : null}
        {visible.map((entry) => {
          const style: CssVars = {
            '--bg': entry.data_url
              ? `url(${JSON.stringify(entry.data_url)})`
              : fallbackBackground(entry.name),
            '--h': 112,
          };
          const faved = favorites.includes(entry.path);
          const onMonitor = perMonitor ? monitors.find((m) => m.path === entry.path) : undefined;
          return (
            <div key={entry.path} className="wall-c">
              <button
                type="button"
                className={entry.active ? 'wall on' : 'wall'}
                style={style}
                aria-pressed={entry.active}
                aria-label={`Apply wallpaper ${entry.name}`}
                onClick={() => void apply(entry)}
              >
                <span className="sel">
                  <Icon name="check" />
                </span>
                <span>
                  {entry.name}
                  <em>{onMonitor ? onMonitor.label : (entry.resolution ?? '')}</em>
                </span>
              </button>
              <button
                type="button"
                className={faved ? 'wall-h on' : 'wall-h'}
                aria-pressed={faved}
                aria-label={faved ? `Unfavorite ${entry.name}` : `Favorite ${entry.name}`}
                onClick={() => toggleFavorite(entry.path)}
              >
                <Icon name="heart" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
