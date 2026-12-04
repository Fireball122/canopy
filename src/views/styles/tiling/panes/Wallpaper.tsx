import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  type DesktopWallpaperState,
  getDesktopWallpaperState,
  setDesktopWallpaperState,
  type WallpaperEntry,
} from '../../../../services/hostBridge';
import { useActions, useData, useMeta } from '../context';
import { Segs, Tgl } from '../ui';

const thumb = (w: WallpaperEntry | undefined): { backgroundImage?: string } =>
  w?.data_url ? { backgroundImage: `url("${w.data_url}")` } : {};

/** Slideshow interval steps the classic Settings page offers (minutes); 0 = slideshow off. */
const SHOW_STEPS = [0, 1, 5, 10, 15, 30, 60, 120, 360, 720, 1440];
const stepLabel = (m: number): string =>
  m === 0 ? 'off' : m < 60 ? `${m}m` : m === 1440 ? '24h' : `${m / 60}h`;

/** Search / favourites / folder / slideshow / per-display controls above the grid. */
export const WallBarPane: React.FC = () => {
  const { wallpapers } = useData();
  const { wall } = useMeta();
  const { settings, updateSettings } = useSettings();
  const a = useActions();
  const [host, setHost] = useState<DesktopWallpaperState | null>(null);

  // The host owns the live slideshow, so mirror its real state once instead of trusting storage.
  useEffect(() => {
    let live = true;
    getDesktopWallpaperState()
      .then((state) => {
        if (!live) return;
        setHost(state);
        updateSettings({
          wallpaperSlideshowEnabled: state.slideshow_enabled,
          wallpaperSlideshowMinutes: state.slideshow_minutes,
          wallpaperShuffle: state.shuffle,
        });
      })
      .catch((err: unknown) => console.warn('[tiling] could not read wallpaper state', err));
    return () => {
      live = false;
    };
  }, [updateSettings]);

  const enabled = settings.wallpaperSlideshowEnabled;
  const minutes = settings.wallpaperSlideshowMinutes;
  const pushShow = (next: {
    slideshow_enabled: boolean;
    slideshow_minutes: number;
    shuffle: boolean;
  }) =>
    setDesktopWallpaperState(next).catch((err: unknown) => {
      console.warn('[tiling] could not update slideshow', err);
      a.toast('could not update slideshow', '!');
    });

  const cycleShow = () => {
    const cur = enabled ? SHOW_STEPS.indexOf(minutes) : 0;
    const next = SHOW_STEPS[(Math.max(0, cur) + 1) % SHOW_STEPS.length];
    const on = next !== 0;
    const mins = on ? next : minutes;
    updateSettings({ wallpaperSlideshowEnabled: on, wallpaperSlideshowMinutes: mins });
    void pushShow({
      slideshow_enabled: on,
      slideshow_minutes: mins,
      shuffle: settings.wallpaperShuffle,
    });
    a.toast(on ? `slideshow every ${stepLabel(mins)}` : 'slideshow off', '▣');
  };
  const toggleShuffle = () => {
    const v = !settings.wallpaperShuffle;
    updateSettings({ wallpaperShuffle: v });
    void pushShow({ slideshow_enabled: enabled, slideshow_minutes: minutes, shuffle: v });
    a.toast(`slideshow shuffle ${v ? 'on' : 'off'}`, '▣');
  };

  const perMonitor = settings.wallpaperPerMonitor;
  const monitors = host?.monitors ?? [];
  const monitorSupported = host?.per_monitor_supported === true && monitors.length > 1;
  const togglePerMonitor = () => {
    const v = !perMonitor;
    updateSettings({ wallpaperPerMonitor: v });
    a.setWall({ monitor: v ? (monitors[0]?.id ?? null) : null });
    a.toast(`per-monitor wallpapers ${v ? 'on' : 'off'}`, '▣');
  };
  const cycleMonitor = () => {
    if (monitors.length === 0) return;
    const i = monitors.findIndex((m) => m.id === wall.monitor);
    a.setWall({ monitor: monitors[(i + 1) % monitors.length].id });
  };
  const monitorLabel = monitors.find((m) => m.id === wall.monitor)?.label ?? 'display';

  return (
    <div className="row apps-bar wall-bar">
      <div className="srch f1 it">
        <span className="pr">❯</span>
        <input
          aria-label="Filter wallpapers"
          placeholder="filter wallpapers…"
          spellCheck={false}
          autoComplete="off"
          value={wall.query}
          onChange={(e) => a.setWall({ query: e.currentTarget.value })}
        />
      </div>
      <button
        type="button"
        tabIndex={-1}
        className={`chip it${wall.favOnly ? ' on' : ''}`}
        aria-pressed={wall.favOnly}
        title="show favorites only"
        onClick={() => a.setWall({ favOnly: !wall.favOnly })}
      >
        {wall.favOnly ? '♥' : '♡'} favs
      </button>
      <button
        type="button"
        tabIndex={-1}
        className={`chip it${enabled ? ' on' : ''}`}
        title="wallpaper slideshow — click to cycle the interval"
        aria-label={`Slideshow ${enabled ? `every ${stepLabel(minutes)}` : 'off'}. Click to change.`}
        onClick={cycleShow}
      >
        slideshow {enabled ? stepLabel(minutes) : 'off'}
      </button>
      {enabled ? (
        <button
          type="button"
          tabIndex={-1}
          className={`chip it${settings.wallpaperShuffle ? ' on' : ''}`}
          aria-pressed={settings.wallpaperShuffle}
          title="random wallpaper on each rotation"
          onClick={toggleShuffle}
        >
          ⇄ shuffle
        </button>
      ) : null}
      {monitorSupported ? (
        <>
          <button
            type="button"
            tabIndex={-1}
            className={`chip it${perMonitor ? ' on' : ''}`}
            aria-pressed={perMonitor}
            title="assign different wallpapers to each display"
            onClick={togglePerMonitor}
          >
            per-display
          </button>
          {perMonitor ? (
            <button
              type="button"
              tabIndex={-1}
              className="chip it"
              title="display the next click applies to"
              onClick={cycleMonitor}
            >
              ▭ {monitorLabel}
            </button>
          ) : null}
        </>
      ) : null}
      <button
        type="button"
        tabIndex={-1}
        className="kb it"
        title="choose wallpaper folder"
        aria-label="Choose wallpaper folder"
        onClick={a.pickWallpaperFolder}
      >
        folder…
      </button>
      <button
        type="button"
        tabIndex={-1}
        className="kb it"
        title="rescan wallpaper folder"
        aria-label="Rescan wallpaper folder"
        onClick={a.refreshWallpapers}
      >
        ↻
      </button>
      <span className="cnt" aria-live="polite">
        {wallpapers.length} images
      </span>
    </div>
  );
};

export const WallGridPane: React.FC = () => {
  const { wallpapers } = useData();
  const { wall } = useMeta();
  const { settings, updateSettings } = useSettings();
  const a = useActions();
  const favs = settings.wallpaperFavorites ?? [];
  const list = useMemo(() => {
    const q = wall.query.trim().toLowerCase();
    const found = wallpapers.filter(
      (w) => (!q || w.name.toLowerCase().includes(q)) && (!wall.favOnly || favs.includes(w.path)),
    );
    if (wall.favOnly) return found;
    return [
      ...found.filter((w) => favs.includes(w.path)),
      ...found.filter((w) => !favs.includes(w.path)),
    ];
  }, [wallpapers, wall.query, wall.favOnly, favs]);

  if (wallpapers.length === 0) {
    return <div className="empty">no wallpapers found — choose a folder with “folder…”</div>;
  }
  if (list.length === 0) {
    return <div className="empty">no wallpapers match the filter</div>;
  }
  const toggleFav = (w: WallpaperEntry) => {
    const has = favs.includes(w.path);
    updateSettings({
      wallpaperFavorites: has ? favs.filter((p) => p !== w.path) : [...favs, w.path],
    });
  };
  return (
    <div className="walls">
      {list.map((w) => {
        const fav = favs.includes(w.path);
        return (
          <div key={w.path} className={`wp it${w.active ? ' sel' : ''}`} style={thumb(w)}>
            <button
              type="button"
              tabIndex={-1}
              className="wp-hit"
              data-hit=""
              aria-label={`Set wallpaper ${w.name}`}
              aria-pressed={w.active}
              onClick={() =>
                a.setWallpaper(
                  w,
                  settings.wallpaperPerMonitor ? (wall.monitor ?? undefined) : undefined,
                )
              }
            />
            <button
              type="button"
              tabIndex={-1}
              className={`wfav${fav ? ' on' : ''}`}
              aria-label={fav ? `Unfavorite ${w.name}` : `Favorite ${w.name}`}
              aria-pressed={fav}
              onClick={() => toggleFav(w)}
            >
              {fav ? '♥' : '♡'}
            </button>
            <div className="wl">
              <span>{w.name}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const WallPreviewPane: React.FC = () => {
  const { wallpapers } = useData();
  const active = wallpapers.find((w) => w.active) ?? wallpapers[0];
  return (
    <div className="wprev" style={thumb(active)}>
      <div className="mockbar" />
      <div className="mockwin" />
      <div className="mockwin2" />
    </div>
  );
};

export const WallPalettePane: React.FC = () => {
  const { wallColors } = useData();
  const { prefs, adaptive } = useMeta();
  const a = useActions();
  const source = prefs.accent === 'album' ? 'album' : prefs.accent === 'wall' ? 'wall' : null;
  const waiting = source !== null && !adaptive;
  const enable = (v: 'wall' | 'album') => {
    a.setPref('accent', v);
    a.toast(`adaptive theme ← ${v === 'wall' ? 'wallpaper' : 'album art'}`, '◐');
  };
  return (
    <div className="col gap6 wpal">
      <div className="swatches">
        {wallColors.length === 0 ? <span className="dim">no palette yet</span> : null}
        {wallColors.map((c) => (
          <button
            key={c}
            type="button"
            tabIndex={-1}
            className={`swa${prefs.accent === 'custom' && prefs.custom === c ? ' sel' : ''}`}
            style={{ background: c }}
            title="use as accent"
            aria-label={`Use ${c} as accent`}
            onClick={() => {
              a.setPref('custom', c);
              a.setPref('accent', 'custom');
              a.toast(`accent → ${c}`, '◐');
            }}
          />
        ))}
      </div>
      <Tgl
        on={source !== null}
        label="adaptive theme"
        hint={waiting ? 'extracting…' : source !== null ? 'live' : undefined}
        onToggle={() => {
          if (source !== null) {
            a.setPref('accent', 'auto');
            a.toast('adaptive theme off', '◐');
          } else enable('wall');
        }}
      />
      <div className="row it" style={{ padding: 3 }}>
        <span className="sub f1">derive from</span>
        <Segs<'wall' | 'album' | 'off'>
          name="adaptive source"
          value={source ?? 'off'}
          options={[
            { value: 'wall', label: 'wallpaper' },
            { value: 'album', label: 'album art' },
          ]}
          onChange={(v) => {
            if (v !== 'off') enable(v);
          }}
        />
      </div>
    </div>
  );
};
