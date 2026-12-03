import { useCallback, useEffect, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  applyWallpaper,
  getWallpapers,
  pickWallpaperFolder,
  setDesktopWallpaper,
  setWallpaperDirectory,
  type WallpaperEntry,
} from '../../../../services/hostBridge';
import { hueOf } from '../format';
import { Icon } from '../icons';
import { useToast } from '../toast';
import type { CssVars } from '../types';

function fallbackBackground(name: string): string {
  const h = hueOf(name);
  return `radial-gradient(90% 70% at 20% 20%, hsl(${h} 55% 45%), transparent 60%), radial-gradient(80% 80% at 85% 80%, hsl(${(h + 60) % 360} 55% 40%), transparent 60%), linear-gradient(160deg, hsl(${h} 40% 12%), hsl(${h} 35% 22%))`;
}

export function WallpaperTab() {
  const { settings, updateSettings } = useSettings();
  const toast = useToast();
  const [list, setList] = useState<WallpaperEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setList(await getWallpapers());
    } catch (error) {
      console.warn('[bento] wallpapers unavailable', error);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const apply = async (entry: WallpaperEntry) => {
    setList((items) => items.map((w) => ({ ...w, active: w.path === entry.path })));
    try {
      const ok = await setDesktopWallpaper(entry.path);
      if (!ok) await applyWallpaper(entry.path);
      toast(`Wallpaper · ${entry.name}`, { icon: 'image', ms: 1800 });
      updateSettings({ activeWallpaperPath: entry.path });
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
      updateSettings({ wallpaperDirectory: folder });
      setList(await setWallpaperDirectory(folder));
    } catch (error) {
      console.warn('[bento] wallpaper folder change failed', error);
      toast('Could not open that folder', { icon: 'x' });
    }
  };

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
    <div className="walls scroll">
      {list.map((entry) => {
        const style: CssVars = {
          '--bg': entry.data_url
            ? `url(${JSON.stringify(entry.data_url)})`
            : fallbackBackground(entry.name),
          '--h': 112,
        };
        return (
          <button
            key={entry.path}
            type="button"
            className={entry.active ? 'wall on' : 'wall'}
            style={style}
            aria-pressed={entry.active}
            onClick={() => void apply(entry)}
          >
            <span className="sel">
              <Icon name="check" />
            </span>
            <span>
              {entry.name}
              <em>{entry.resolution ?? ''}</em>
            </span>
          </button>
        );
      })}
    </div>
  );
}
