import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  applyWallpaper,
  setDesktopWallpaper,
  setDesktopWallpaperState,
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

const Tile: React.FC<{ entry: WallpaperEntry; onPick: (e: WallpaperEntry) => void }> = ({
  entry,
  onPick,
}) => {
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

  const pick = async (entry: WallpaperEntry) => {
    try {
      const ok = await setDesktopWallpaper(entry.path);
      if (!ok) await applyWallpaper(entry.path);
      toast(`Wallpaper · ${entry.name}`);
    } catch (err) {
      console.warn('[aurora] could not apply wallpaper', err);
      toast(`Could not apply ${entry.name}`);
    }
    reload();
  };

  const setSlideshow = (enabled: boolean) => {
    updateSettings({ wallpaperSlideshowEnabled: enabled });
    setDesktopWallpaperState({
      slideshow_enabled: enabled,
      slideshow_minutes: settings.wallpaperSlideshowMinutes,
      shuffle: settings.wallpaperShuffle,
    }).catch((err: unknown) => console.warn('[aurora] could not update slideshow', err));
  };

  return (
    <>
      <div className="au-p-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">Desktop</div>
          <h2 className="au-h-title">Wallpaper</h2>
        </div>
        <label className="au-w-match">
          <span>Match theme to wallpaper</span>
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
      <div className="au-w-grid au-scroll au-rise" style={rise(1)}>
        {wallpapers.length === 0 && <div className="au-empty-note">No wallpapers found</div>}
        {wallpapers.map((w) => (
          <Tile key={w.path} entry={w} onPick={(e) => void pick(e)} />
        ))}
        <article className="au-card au-wp-auto">
          <div>
            <div className="au-eyebrow">Auto-cycle</div>
            <div className="auto-title">{cycleLabel(settings.wallpaperSlideshowMinutes)}</div>
          </div>
          <div className="auto-foot">
            <span className="au-muted au-small">
              {settings.wallpaperSlideshowEnabled ? 'On' : 'Off'}
            </span>
            <Switch
              on={settings.wallpaperSlideshowEnabled}
              label="Auto-cycle wallpapers"
              onChange={setSlideshow}
            />
          </div>
        </article>
      </div>
    </>
  );
};
