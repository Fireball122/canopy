import type React from 'react';
import { memo } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { useActions, useData, useLive, useNowDate } from './context';
import { WORKSPACES, wsKey } from './layout';
import { Capi } from './ui';
import { pad } from './util';
import { artFor, sparkPercent, tempText } from './wx';

export type Mode = 'NORMAL' | 'ZOOM' | 'CMD' | 'INSERT' | 'SWAP' | 'HELP' | 'POWER' | 'REMIND';

const MODE_COL: Record<Mode, string> = {
  NORMAL: '',
  ZOOM: 'var(--peach)',
  CMD: 'var(--blue)',
  INSERT: 'var(--green)',
  SWAP: 'var(--mauve)',
  HELP: 'var(--yellow)',
  POWER: 'var(--red)',
  REMIND: 'var(--teal)',
};

const WX_GLYPH = { sun: '☀', part: '⛅', cloud: '☁', rain: '☂', snow: '❄' } as const;

interface TopBarProps {
  ws: number;
  count: number;
  occupied: boolean[];
  urgent: boolean[];
}

export const TopBar = memo(function TopBar({ ws, count, occupied, urgent }: TopBarProps) {
  const { weather, tempUnit, dndActive, caffeineActive } = useData();
  const a = useActions();
  return (
    <header className="tl-bar">
      <div className="brand">
        <span className="logo">
          <Capi />
        </span>
        canopy
      </div>
      <nav className="wsnav" aria-label="Workspaces">
        {WORKSPACES.slice(0, count).map((w, i) => (
          <button
            key={w.key}
            type="button"
            tabIndex={-1}
            title={`${wsKey(i)} · ${w.name}`}
            aria-label={`Workspace ${wsKey(i)}: ${w.name}`}
            aria-current={i === ws ? 'true' : undefined}
            className={`wsb${i === ws ? ' on' : ''}${occupied[i] ? ' occ' : ''}${urgent[i] ? ' urg' : ''}`}
            onClick={() => a.goWs(i)}
          >
            {wsKey(i)}
          </button>
        ))}
      </nav>
      <div className="wsname">
        <i>~/</i>
        {WORKSPACES[ws].name}
      </div>
      <div className="sp" />
      <div className="tray">
        <button
          type="button"
          tabIndex={-1}
          className={`ic${dndActive ? ' on' : ''}`}
          title="Do not disturb"
          aria-pressed={dndActive}
          onClick={a.toggleDnd}
        >
          ☾ dnd
        </button>
        <button
          type="button"
          tabIndex={-1}
          className={`ic${caffeineActive ? ' on' : ''}`}
          title="Keep awake"
          aria-pressed={caffeineActive}
          onClick={a.toggleAwake}
        >
          ◉ awake
        </button>
        <button
          type="button"
          tabIndex={-1}
          className="ic on"
          title="Screen snip"
          aria-label="Screen snip"
          onClick={a.snip}
        >
          ✂
        </button>
        <span className="wx">
          {weather.isLive
            ? `${WX_GLYPH[artFor(weather.code)]} ${tempText(weather.temp, weather.unit, tempUnit, true)}`
            : '— weather n/a'}
        </span>
        <button type="button" className="cmdbtn" tabIndex={-1} onClick={() => a.openPalette()}>
          <span>:cmd</span>
          <span className="k">^K</span>
        </button>
      </div>
    </header>
  );
});

interface StatusBarProps {
  mode: Mode;
  ws: number;
  paneTitle: string;
  zoomed: boolean;
  msg: { text: string; kind: 'info' | 'ok' | 'warn'; seq: number };
}

export const StatusBar: React.FC<StatusBarProps> = ({ mode, ws, paneTitle, zoomed, msg }) => {
  const { stats, battery, volume } = useData();
  const d = useNowDate(1000);
  const { hist } = useLive();
  const a = useActions();
  const { settings } = useSettings();
  const spark = sparkPercent(hist.cpu.slice(-8));
  const h12 = settings.clockFormat === '12h';
  const hour = h12 ? d.getHours() % 12 || 12 : d.getHours();
  const vol = volume === 0 ? '🔇 mute' : `${volume < 40 ? '🔈' : '🔊'} ${volume}%`;
  const bat = battery?.has_battery
    ? `${battery.charging ? '⚡' : '▮'} ${Math.round(battery.percent)}%`
    : battery
      ? '⚡ AC'
      : '— bat';
  const col = MODE_COL[mode];
  return (
    <footer className="tl-status">
      <div className="l">
        <div
          className="seg st-mode"
          style={col ? { background: col, color: '#0c0f0d' } : undefined}
        >
          {mode}
        </div>
        <div className="seg st-ws">
          {wsKey(ws)} {WORKSPACES[ws].name}
        </div>
        <div className="seg st-pane">
          ▸ {paneTitle}
          {zoomed ? ' ⤢' : ''}
        </div>
      </div>
      <div key={msg.seq} className="st-msg pop" aria-live="polite">
        <b>{msg.kind === 'ok' ? '✓' : msg.kind === 'warn' ? '!' : '›'}</b>
        {msg.text}
      </div>
      <div className="r">
        <div className="seg net">
          ↓{Math.round(stats.net_down_kbps)}K ↑{Math.round(stats.net_up_kbps)}K
        </div>
        <div className="seg cpu">
          {spark} {Math.round(stats.cpu_usage)}%
        </div>
        <button
          type="button"
          tabIndex={-1}
          className="seg vol"
          aria-label="Toggle mute"
          onClick={a.toggleMute}
        >
          {vol}
        </button>
        <div className="seg bat">{bat}</div>
        <div className="seg clk">
          {pad(hour)}:{pad(d.getMinutes())}:{pad(d.getSeconds())}
        </div>
      </div>
    </footer>
  );
};
