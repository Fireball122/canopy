import { useCallback, useEffect, useState } from 'react';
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
import { useIsland } from '../context';
import { Icon } from '../icons';
import { type CssVars, warn } from '../model';
import { errText, reportFail, reportOk } from '../notices';
import { loadImage, swatchesFromImage } from '../palette';
import { Sheet } from '../Sheet';

interface SceneProps {
  active: boolean;
}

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

const friendlyName = (entry: WallpaperEntry): string =>
  entry.name
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim() || 'Wallpaper';

const Picture = ({ entry }: { entry: WallpaperEntry }) =>
  entry.data_url ? (
    <img className="wp-full" src={entry.data_url} alt="" loading="lazy" draggable={false} />
  ) : (
    <div className="wp-fallback" />
  );

const Toggle = ({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) => (
  <button type="button" className="tg" aria-label={label} aria-pressed={on} onClick={onToggle} />
);

export const WallpaperScene = ({ active }: SceneProps) => {
  const { settings, updateSettings } = useSettings();
  const { notify } = useIsland();
  const [list, setList] = useState<WallpaperEntry[]>([]);
  const [swatches, setSwatches] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<'folder' | 'scan' | null>(null);
  const [hostState, setHostState] = useState<DesktopWallpaperState | null>(null);
  const [target, setTarget] = useState('all');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const favorites = settings.wallpaperFavorites ?? [];

  const refresh = useCallback(async () => {
    const entries = await getWallpapers();
    setList(entries);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!active || loaded) return;
    let alive = true;
    getWallpapers()
      .then((entries) => {
        if (alive) {
          setList(entries);
          setLoaded(true);
        }
      })
      .catch((err: unknown) => {
        warn('wallpapers unavailable', err);
        if (alive) {
          setLoaded(true);
          reportFail(notify, 'Wallpapers unavailable', errText(err), 'image');
        }
      });
    return () => {
      alive = false;
    };
  }, [active, loaded, notify]);

  // The slideshow and per-monitor state live in the host; mirror the real values when shown.
  useEffect(() => {
    if (!active || hostState) return;
    let alive = true;
    getDesktopWallpaperState()
      .then((state) => {
        if (!alive) return;
        setHostState(state);
        updateSettings({
          wallpaperSlideshowEnabled: state.slideshow_enabled,
          wallpaperSlideshowMinutes: state.slideshow_minutes,
        });
      })
      .catch((err: unknown) => warn('wallpaper state unavailable', err));
    return () => {
      alive = false;
    };
  }, [active, hostState, updateSettings]);

  const monitors = hostState?.per_monitor_supported ? hostState.monitors : [];
  const perMonitor = settings.wallpaperPerMonitor && monitors.length > 1;
  const targetMonitor = perMonitor ? monitors.find((m) => m.id === target) : undefined;

  const sorted = [...list].sort(
    (a, b) => Number(favorites.includes(b.path)) - Number(favorites.includes(a.path)),
  );
  const current = list.find((w) => w.active) ?? list[0];
  const currentIndex = current ? list.indexOf(current) : -1;
  const currentUrl = current?.data_url;

  useEffect(() => {
    if (!currentUrl) {
      setSwatches([]);
      return;
    }
    let alive = true;
    loadImage(currentUrl)
      .then((img) => {
        if (alive) setSwatches(swatchesFromImage(img));
      })
      .catch((err: unknown) => {
        warn('wallpaper palette unavailable', err);
        if (alive) setSwatches([]);
      });
    return () => {
      alive = false;
    };
  }, [currentUrl]);

  const apply = async (entry: WallpaperEntry) => {
    const monitor = targetMonitor;
    if (!monitor) setList((prev) => prev.map((w) => ({ ...w, active: w.path === entry.path })));
    try {
      if (entry.data_url) {
        await applyThemeFromImageSrc(
          entry.data_url,
          settings.themeMode,
          settings.customAccentColor,
          settings.trueOledMode,
        );
      }
      if (monitor) {
        await setMonitorWallpaper(monitor.id, entry.path);
      } else {
        if (!(await setDesktopWallpaper(entry.path)))
          throw new Error('Windows rejected the wallpaper');
        updateSettings({ activeWallpaperPath: entry.path });
      }
      reportOk(
        notify,
        'Wallpaper applied',
        monitor ? `${friendlyName(entry)} · ${monitor.label}` : friendlyName(entry),
        'Wallpaper',
        'image',
      );
    } catch (err) {
      warn('could not apply wallpaper', err);
      reportFail(
        notify,
        "Couldn't apply wallpaper",
        `${friendlyName(entry)} · ${errText(err)}`,
        'image',
      );
      // Drop the optimistic "active" badge: re-read what Windows actually shows.
      refresh().catch((e: unknown) => warn('could not re-read wallpapers', e));
    }
  };

  const browseFolder = async () => {
    setBusy('folder');
    try {
      const chosen = await pickWallpaperFolder(settings.wallpaperDirectory);
      if (!chosen) return; // cancelled
      const entries = await setWallpaperDirectory(chosen);
      updateSettings({ wallpaperDirectory: chosen });
      setList(entries);
      setLoaded(true);
      reportOk(
        notify,
        'Wallpaper folder changed',
        `${entries.length} images`,
        'Wallpaper',
        'folder',
      );
    } catch (err) {
      warn('could not change wallpaper folder', err);
      reportFail(notify, "Couldn't change the wallpaper folder", errText(err), 'folder');
    } finally {
      setBusy(null);
    }
  };

  const rescan = async () => {
    setBusy('scan');
    try {
      await refresh();
    } catch (err) {
      warn('could not rescan wallpapers', err);
      reportFail(notify, "Couldn't rescan wallpapers", errText(err), 'refresh');
    } finally {
      setBusy(null);
    }
  };

  const toggleFavorite = (path: string) =>
    updateSettings({
      wallpaperFavorites: favorites.includes(path)
        ? favorites.filter((p) => p !== path)
        : [...favorites, path],
    });

  const pushSlideshow = (patch: {
    slideshow_enabled?: boolean;
    slideshow_minutes?: number;
    shuffle?: boolean;
  }) => {
    setDesktopWallpaperState({
      slideshow_enabled: settings.wallpaperSlideshowEnabled,
      slideshow_minutes: settings.wallpaperSlideshowMinutes,
      shuffle: settings.wallpaperShuffle,
      ...patch,
    }).catch((err: unknown) => {
      warn('could not update slideshow', err);
      reportFail(notify, "Couldn't update the slideshow", errText(err), 'refresh');
    });
  };

  return (
    <div className="wpx">
      <div className="wp-big">
        {current ? <Picture entry={current} /> : <div className="wp-fallback" />}
        <div className="mini-island" />
        <div className="wp-cap">
          <div>
            <b>{current ? friendlyName(current) : loaded ? 'No wallpapers found' : 'Loading…'}</b>
          </div>
          {current && (
            <span>
              {current.active ? 'Active' : 'Not applied'} · {currentIndex + 1}/{list.length}
            </span>
          )}
        </div>
      </div>
      <div className="wp-r">
        <div className="wp-grid">
          {sorted.length === 0 && loaded && (
            <div className="empty">
              <Icon name="image" size={26} />
              <b>No wallpapers in this folder</b>
              <span>Choose another folder below</span>
            </div>
          )}
          {sorted.map((entry) => {
            const fav = favorites.includes(entry.path);
            return (
              <div key={entry.path} className="wt-wrap">
                <button
                  type="button"
                  className={`wt${entry === current ? ' on' : ''}`}
                  aria-pressed={entry === current}
                  aria-label={`Apply ${friendlyName(entry)}`}
                  onClick={() => void apply(entry)}
                >
                  <Picture entry={entry} />
                  <span>{friendlyName(entry)}</span>
                </button>
                <button
                  type="button"
                  className={`wt-fav${fav ? ' on' : ''}`}
                  aria-label={
                    fav ? `Unfavourite ${friendlyName(entry)}` : `Favourite ${friendlyName(entry)}`
                  }
                  aria-pressed={fav}
                  onClick={() => toggleFavorite(entry.path)}
                >
                  <Icon name="heart" size={12} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="card wp-pal">
          <div className="eyebrow">Palette</div>
          <div className="sws">
            {swatches.map((hex) => {
              const style: CssVars = { '--c': hex };
              return <i key={hex} style={style} title={hex} />;
            })}
          </div>
          <button
            type="button"
            className="rbtn sm"
            aria-label="Choose wallpaper folder"
            title="Choose wallpaper folder"
            disabled={busy !== null}
            onClick={() => void browseFolder()}
          >
            <Icon
              name={busy === 'folder' ? 'refresh' : 'folder'}
              size={14}
              className={busy === 'folder' ? 'spin' : undefined}
            />
          </button>
          <button
            type="button"
            className="rbtn sm"
            aria-label="Rescan wallpaper folder"
            title="Rescan wallpaper folder"
            disabled={busy !== null}
            onClick={() => void rescan()}
          >
            <Icon name="refresh" size={14} className={busy === 'scan' ? 'spin' : undefined} />
          </button>
          <button
            type="button"
            className="tchip"
            aria-haspopup="dialog"
            aria-pressed={settings.wallpaperSlideshowEnabled}
            onClick={() => setOptionsOpen(true)}
          >
            <Icon name="sliders" size={13} />
            {settings.wallpaperSlideshowEnabled
              ? `Slideshow ${settings.wallpaperSlideshowMinutes}m`
              : 'Slideshow'}
          </button>
        </div>
      </div>
      {optionsOpen && (
        <Sheet
          title="Wallpaper options"
          icon="image"
          onClose={() => setOptionsOpen(false)}
          width={440}
        >
          <div className="row">
            <div className="rt">
              <b>Folder</b>
              <span className="path">
                {settings.wallpaperDirectory || 'Default wallpaper folder'}
              </span>
            </div>
            <div className="rc">
              <button
                type="button"
                className="tchip"
                disabled={busy !== null}
                onClick={() => void browseFolder()}
              >
                <Icon name="folder" size={13} />
                Browse
              </button>
            </div>
          </div>
          <div className="row">
            <div className="rt">
              <b>Slideshow</b>
              <span>Cycle desktop backgrounds on a timer</span>
            </div>
            <div className="rc">
              <Toggle
                label="Slideshow"
                on={settings.wallpaperSlideshowEnabled}
                onToggle={() => {
                  const next = !settings.wallpaperSlideshowEnabled;
                  updateSettings({ wallpaperSlideshowEnabled: next });
                  pushSlideshow({ slideshow_enabled: next });
                }}
              />
            </div>
          </div>
          <div className="row">
            <div className="rt">
              <b>Interval</b>
              <span>How often to switch</span>
            </div>
            <div className="rc">
              <select
                className="fld"
                aria-label="Slideshow interval"
                value={settings.wallpaperSlideshowMinutes}
                disabled={!settings.wallpaperSlideshowEnabled}
                onChange={(e) => {
                  const minutes = Number(e.target.value);
                  updateSettings({ wallpaperSlideshowMinutes: minutes });
                  pushSlideshow({ slideshow_minutes: minutes });
                }}
              >
                {INTERVALS.map(([minutes, label]) => (
                  <option key={minutes} value={minutes}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="row">
            <div className="rt">
              <b>Shuffle</b>
              <span>Pick a random wallpaper on each rotation</span>
            </div>
            <div className="rc">
              <Toggle
                label="Shuffle"
                on={Boolean(settings.wallpaperShuffle)}
                onToggle={() => {
                  const next = !settings.wallpaperShuffle;
                  updateSettings({ wallpaperShuffle: next });
                  pushSlideshow({ shuffle: next });
                }}
              />
            </div>
          </div>
          <div className="row">
            <div className="rt">
              <b>Per-monitor wallpapers</b>
              <span>
                {hostState?.per_monitor_supported === false
                  ? 'Not supported on this PC'
                  : 'Pick which display a wallpaper is applied to'}
              </span>
            </div>
            <div className="rc">
              <Toggle
                label="Per-monitor wallpapers"
                on={settings.wallpaperPerMonitor}
                onToggle={() =>
                  updateSettings({ wallpaperPerMonitor: !settings.wallpaperPerMonitor })
                }
              />
            </div>
          </div>
          {perMonitor && (
            <div className="mon" role="group" aria-label="Apply wallpapers to">
              <button
                type="button"
                className={target === 'all' ? 'on' : undefined}
                aria-pressed={target === 'all'}
                onClick={() => setTarget('all')}
              >
                <Icon name="monitor" size={13} />
                All displays
              </button>
              {monitors.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  className={target === m.id ? 'on' : undefined}
                  aria-pressed={target === m.id}
                  onClick={() => setTarget(m.id)}
                >
                  <Icon name="monitor" size={13} />
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
};
