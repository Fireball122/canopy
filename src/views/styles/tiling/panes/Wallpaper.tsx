import type React from 'react';
import type { WallpaperEntry } from '../../../../services/hostBridge';
import { useActions, useData, useMeta } from '../context';
import { Segs, Tgl } from '../ui';

const thumb = (w: WallpaperEntry | undefined): { backgroundImage?: string } =>
  w?.data_url ? { backgroundImage: `url("${w.data_url}")` } : {};

export const WallGridPane: React.FC = () => {
  const { wallpapers } = useData();
  const a = useActions();
  if (wallpapers.length === 0) {
    return <div className="empty">no wallpapers found — choose a folder in Settings</div>;
  }
  return (
    <div className="walls">
      {wallpapers.map((w) => (
        <button
          key={w.path}
          type="button"
          tabIndex={-1}
          className={`wp it${w.active ? ' sel' : ''}`}
          style={thumb(w)}
          aria-label={`Set wallpaper ${w.name}`}
          aria-pressed={w.active}
          onClick={() => a.setWallpaper(w)}
        >
          <div className="wl">
            <span>{w.name}</span>
          </div>
        </button>
      ))}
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
