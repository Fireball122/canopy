import { useEffect, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  applyWallpaper,
  getWallpapers,
  setDesktopWallpaper,
  setDesktopWallpaperState,
  type WallpaperEntry,
} from '../../../../services/hostBridge';
import { applyThemeFromImageSrc } from '../../../../services/palette';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { type CssVars, warn } from '../model';
import { loadImage, swatchesFromImage } from '../palette';

interface SceneProps {
  active: boolean;
}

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

export const WallpaperScene = ({ active }: SceneProps) => {
  const { settings, updateSettings } = useSettings();
  const { notify } = useIsland();
  const [list, setList] = useState<WallpaperEntry[]>([]);
  const [swatches, setSwatches] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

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
      .catch((err: unknown) => warn('wallpapers unavailable', err));
    return () => {
      alive = false;
    };
  }, [active, loaded]);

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
    setList((prev) => prev.map((w) => ({ ...w, active: w.path === entry.path })));
    try {
      if (entry.data_url) {
        await applyThemeFromImageSrc(
          entry.data_url,
          settings.themeMode,
          settings.customAccentColor,
          settings.trueOledMode,
        );
      }
      const ok = await setDesktopWallpaper(entry.path);
      if (!ok) await applyWallpaper(entry.path);
      notify({
        type: 'info',
        title: 'Wallpaper applied',
        sub: friendlyName(entry),
        tag: 'Wallpaper',
        color: 'var(--accent)',
        icon: 'image',
      });
    } catch (err) {
      warn('could not apply wallpaper', err);
      notify({
        type: 'info',
        title: "Couldn't apply wallpaper",
        sub: friendlyName(entry),
        tag: 'Error',
        color: '#e0524f',
        icon: 'image',
      });
    }
  };

  const toggleSlideshow = () => {
    const next = !settings.wallpaperSlideshowEnabled;
    updateSettings({ wallpaperSlideshowEnabled: next });
    setDesktopWallpaperState({
      slideshow_enabled: next,
      slideshow_minutes: settings.wallpaperSlideshowMinutes,
    }).catch((err: unknown) => warn('could not update slideshow', err));
  };

  return (
    <div className="wpx">
      <div className="wp-big">
        {current ? <Picture entry={current} /> : <div className="wp-fallback" />}
        <div className="mini-island" />
        <div className="wp-cap">
          <div>
            <b>{current ? friendlyName(current) : 'No wallpapers found'}</b>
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
          {list.map((entry) => (
            <button
              type="button"
              key={entry.path}
              className={`wt${entry === current ? ' on' : ''}`}
              aria-pressed={entry === current}
              aria-label={`Apply ${friendlyName(entry)}`}
              onClick={() => void apply(entry)}
            >
              <Picture entry={entry} />
              <span>{friendlyName(entry)}</span>
            </button>
          ))}
        </div>
        <div className="card wp-pal">
          <div className="eyebrow">Adaptive palette</div>
          <div className="sws">
            {swatches.map((hex) => {
              const style: CssVars = { '--c': hex };
              return <i key={hex} style={style} title={hex} />;
            })}
          </div>
          <button
            type="button"
            className="tchip"
            aria-pressed={settings.wallpaperSlideshowEnabled}
            onClick={toggleSlideshow}
          >
            <Icon name="refresh" size={13} />
            Slideshow {settings.wallpaperSlideshowMinutes}m
          </button>
        </div>
      </div>
    </div>
  );
};
