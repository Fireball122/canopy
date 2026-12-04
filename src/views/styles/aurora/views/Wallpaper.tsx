import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  getDesktopWallpaperState,
  pickWallpaperFolder,
  setDesktopWallpaper,
  setDesktopWallpaperState,
  setWallpaperDirectory,
  type WallpaperEntry,
} from '../../../../services/hostBridge';
import { css, type RGB } from '../color';
import { Ic } from '../icons';
import type { AuroraTint } from '../prefs';
import { Switch } from '../Slider';
import { rise, type ToastFn } from '../shared';
import { samplePalette } from '../useArtPalette';

interface WallpaperProps {
  wallpapers: WallpaperEntry[];
  reload: () => void;
  toast: ToastFn;
  tint: AuroraTint;
  onTint: (tint: AuroraTint) => void;
}

const INTERVALS: Array<[number, string]> = [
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

const Tile: React.FC<{
  entry: WallpaperEntry;
  favorite: boolean;
  onPick: (e: WallpaperEntry) => void;
  onFavorite: (e: WallpaperEntry) => void;
}> = ({ entry, favorite, onPick, onFavorite }) => {
  const [swatches, setSwatches] = useState<RGB[]>([]);
  const thumb = entry.data_url;
  useEffect(() => {
    if (!thumb) return undefined;
    let live = true;
    samplePalette(thumb)
      .then((p) => {
        if (live) setSwatches(p.slice(0, 3));
      })
      .catch((err: unknown) => console.warn('[aurora] wallpaper swatches unavailable', err));
    return () => {
      live = false;
    };
  }, [thumb]);
  return (
    <div className="au-wp-cell">
      <button
        type="button"
        className={`au-wp${entry.active ? ' sel' : ''}`}
        aria-pressed={entry.active}
        aria-label={`Set wallpaper ${entry.name}`}
        onClick={() => onPick(entry)}
      >
        {thumb && <img src={thumb} alt="" loading="lazy" />}
        <span className="lb">
          <span>{entry.name}</span>
          <span className="sw3">
            {swatches.map((c) => (
              <i key={css(c)} style={{ background: css(c) }} />
            ))}
          </span>
        </span>
        <span className="ck">
          <Ic n="check" />
        </span>
      </button>
      <button
        type="button"
        className={`au-fav au-wp-fav${favorite ? ' on' : ''}`}
        aria-label={favorite ? `Unfavorite ${entry.name}` : `Favorite ${entry.name}`}
        aria-pressed={favorite}
        onClick={() => onFavorite(entry)}
      >
        <Ic n="heart" />
      </button>
    </div>
  );
};

function cycleLabel(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0)
    return `Every ${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  return `Every ${minutes} minutes`;
}

export const Wallpaper: React.FC<WallpaperProps> = ({
  wallpapers,
  reload,
  toast,
  tint,
  onTint,
}) => {
  const { settings, updateSettings } = useSettings();
  const matching = tint === 'wallpaper';
  // Where "match" switches back to when turned off (never 'wallpaper' itself).
  const beforeMatch = useRef<AuroraTint>(tint === 'wallpaper' ? 'art' : tint);
  const favorites = settings.wallpaperFavorites ?? [];
  const [favOnly, setFavOnly] = useState(false);
  const [busy, setBusy] = useState(false);

  // The host owns the live slideshow; mirror it once instead of trusting stored values.
  useEffect(() => {
    let live = true;
    getDesktopWallpaperState()
      .then((state) => {
        if (!live) return;
        updateSettings({
          wallpaperSlideshowEnabled: state.slideshow_enabled,
          wallpaperSlideshowMinutes: state.slideshow_minutes,
        });
      })
      .catch((err: unknown) => console.warn('[aurora] could not read wallpaper state', err));
    return () => {
      live = false;
    };
  }, [updateSettings]);

  const list = useMemo(() => {
    const isFav = (w: WallpaperEntry) => favorites.includes(w.path);
    if (favOnly) return wallpapers.filter(isFav);
    return [...wallpapers].sort((a, b) => Number(isFav(b)) - Number(isFav(a)));
  }, [wallpapers, favorites, favOnly]);

  const pick = async (entry: WallpaperEntry) => {
    try {
      if (!(await setDesktopWallpaper(entry.path))) throw new Error('Wallpaper was not applied');
      updateSettings({ activeWallpaperPath: entry.path });
      toast(`Wallpaper · ${entry.name}`);
    } catch (err) {
      console.warn('[aurora] could not apply wallpaper', err);
      toast(`Could not apply ${entry.name}`);
    }
    reload();
  };

  const toggleFavorite = (entry: WallpaperEntry) => {
    updateSettings({
      wallpaperFavorites: favorites.includes(entry.path)
        ? favorites.filter((p) => p !== entry.path)
        : [...favorites, entry.path],
    });
  };

  const chooseFolder = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const chosen = await pickWallpaperFolder(settings.wallpaperDirectory);
      if (!chosen) return;
      await setWallpaperDirectory(chosen);
      updateSettings({ wallpaperDirectory: chosen });
      reload();
      toast('Wallpaper folder updated');
    } catch (err) {
      console.warn('[aurora] could not change wallpaper folder', err);
      toast('Could not change wallpaper folder');
    } finally {
      setBusy(false);
    }
  };

  const pushSlideshow = (patch: {
    slideshow_enabled?: boolean;
    slideshow_minutes?: number;
    shuffle?: boolean;
  }) => {
    setDesktopWallpaperState({
      slideshow_enabled: settings.wallpaperSlideshowEnabled,
      slideshow_minutes: settings.wallpaperSlideshowMinutes,
      shuffle: Boolean(settings.wallpaperShuffle),
      ...patch,
    }).catch((err: unknown) => {
      console.warn('[aurora] could not update slideshow', err);
      toast('Could not update slideshow');
    });
  };

  return (
    <>
      <div className="au-p-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">Desktop</div>
          <h2 className="au-h-title">Wallpaper</h2>
        </div>
        <div className="au-w-tools">
          <button
            type="button"
            className={`au-pill ico${favOnly ? ' on' : ''}`}
            aria-label="Show favorites only"
            aria-pressed={favOnly}
            title="Favorites only"
            onClick={() => setFavOnly((v) => !v)}
          >
            <Ic n="heart" />
          </button>
          <button
            type="button"
            className="au-pill ico"
            aria-label="Rescan wallpapers"
            title="Rescan wallpapers"
            onClick={() => {
              reload();
              toast('Rescanning wallpapers…');
            }}
          >
            <Ic n="restart" />
          </button>
          <button
            type="button"
            className="au-pill ico"
            aria-label="Choose wallpaper folder"
            title="Choose wallpaper folder"
            disabled={busy}
            onClick={() => void chooseFolder()}
          >
            <Ic n="folder" />
          </button>
          <label className="au-w-match">
            <span>Match theme</span>
            <Switch
              on={matching}
              label="Match theme to wallpaper"
              onChange={(next) => {
                if (next) beforeMatch.current = tint;
                onTint(next ? 'wallpaper' : beforeMatch.current);
              }}
            />
          </label>
        </div>
      </div>
      <div className="au-w-grid au-scroll au-rise" style={rise(1)}>
        {list.length === 0 && (
          <div className="au-empty-note">
            {favOnly ? 'No favorite wallpapers yet' : 'No wallpapers found'}
          </div>
        )}
        {list.map((w) => (
          <Tile
            key={w.path}
            entry={w}
            favorite={favorites.includes(w.path)}
            onPick={(e) => void pick(e)}
            onFavorite={toggleFavorite}
          />
        ))}
        <article className="au-card au-wp-auto">
          <div>
            <div className="au-eyebrow">Auto-cycle</div>
            <div className="auto-title">{cycleLabel(settings.wallpaperSlideshowMinutes)}</div>
          </div>
          <div className="auto-foot">
            {settings.wallpaperSlideshowEnabled ? (
              <div className="auto-opts">
                <select
                  className="au-select"
                  aria-label="Slideshow interval"
                  value={settings.wallpaperSlideshowMinutes}
                  onChange={(e) => {
                    const minutes = Number(e.target.value);
                    updateSettings({ wallpaperSlideshowMinutes: minutes });
                    pushSlideshow({ slideshow_minutes: minutes });
                  }}
                >
                  {INTERVALS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`au-pill sm${settings.wallpaperShuffle ? ' on' : ''}`}
                  aria-pressed={Boolean(settings.wallpaperShuffle)}
                  onClick={() => {
                    const shuffle = !settings.wallpaperShuffle;
                    updateSettings({ wallpaperShuffle: shuffle });
                    pushSlideshow({ shuffle });
                  }}
                >
                  <Ic n="shuffle" />
                  Shuffle
                </button>
              </div>
            ) : (
              <span className="au-muted au-small">Off</span>
            )}
            <Switch
              on={settings.wallpaperSlideshowEnabled}
              label="Auto-cycle wallpapers"
              onChange={(enabled) => {
                updateSettings({ wallpaperSlideshowEnabled: enabled });
                pushSlideshow({ slideshow_enabled: enabled });
              }}
            />
          </div>
        </article>
      </div>
    </>
  );
};
