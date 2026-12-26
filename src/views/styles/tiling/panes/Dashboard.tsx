import type React from 'react';
import { useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { useReminders } from '../../useReminders';
import { dockApps, runningIds } from '../appModel';
import { drawBars } from '../charts';
import { useActions, useData, useMeta, useNowDate, usePlay, usePosition } from '../context';
import { APPS_WS } from '../layout';
import { relDay, remindKey } from '../remind';
import { Capi, LiveCanvas, Seek, Slider, Tgl } from '../ui';
import { lyricIndexAt } from '../useLyrics';
import { fmtTime, pad } from '../util';
import { artFor, sparkline, WX_ART } from '../wx';
import { AppGlyph, useTemp } from './shared';

/* ── clock ── */
function utcLabel(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off < 0 ? '−' : '+';
  const abs = Math.abs(off);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${pad(m)}` : ''}`;
}

export const ClockPane: React.FC = () => {
  const { stats, battery } = useData();
  const d = useNowDate(1000);
  const { settings } = useSettings();
  const h12 = settings.clockFormat === '12h';
  const hour = h12 ? d.getHours() % 12 || 12 : d.getHours();
  const date = d
    .toLocaleDateString('en', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
    .replace(',', '');
  const pct = battery?.has_battery ? Math.round(battery.percent) : null;
  return (
    <div className="clk">
      <div className="big">
        <span>{h12 ? hour : pad(hour)}</span>
        <span className="colon">:</span>
        <span>{pad(d.getMinutes())}</span>
        <span className="sec">{pad(d.getSeconds())}</span>
      </div>
      <div className="sub">{date}</div>
      <div className="dim">
        up {stats.uptime_formatted.replace(/^up\s+/i, '') || '—'} ·{' '}
        <span className="acc">{stats.hostname.toLowerCase()}</span>
      </div>
      <div className="row gap4" style={{ marginTop: 3 }}>
        {battery?.has_battery ? (
          <span className={`chip${battery.charging ? ' ok' : ''}`}>
            {battery.charging ? '⚡ AC' : '▮ BAT'} {pct}%
          </span>
        ) : battery ? (
          <span className="chip ok">⚡ AC</span>
        ) : null}
        <span className="chip">{utcLabel(d)}</span>
        {h12 ? <span className="chip">{d.getHours() >= 12 ? 'PM' : 'AM'}</span> : null}
      </div>
    </div>
  );
};

/* ── weather (compact) ── */
export const WeatherMiniPane: React.FC = () => {
  const { weather } = useData();
  const t = useTemp();
  if (!weather.isLive) {
    return (
      <div className="wxm">
        <div className="col f1" style={{ gap: 2 }}>
          <span className="lbl">{weather.locationName}</span>
          <span className="big">—</span>
          <span className="sub">weather unavailable</span>
        </div>
      </div>
    );
  }
  const art = WX_ART[artFor(weather.code)];
  const hourly = weather.hourly.slice(0, 10).map((x) => x.temp);
  return (
    <div className="wxm">
      <div className="col f1" style={{ gap: 2 }}>
        <span className="lbl">{weather.locationName}</span>
        <span className="big">{t(weather.temp)}</span>
        <span className="sub">
          {weather.condition} ·{' '}
          <span className="dim">
            ↑{t(weather.high, true)} ↓{t(weather.low, true)}
          </span>
        </span>
        <span className="acc" style={{ letterSpacing: 1, marginTop: 2 }}>
          {sparkline(hourly)}
        </span>
      </div>
      <pre className="pre" style={{ fontSize: 11 }}>
        {art.join('\n')}
      </pre>
    </div>
  );
};

/* ── calendar ── */
const WD_MON = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const WD_SUN = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const isoOf = (y: number, m: number, d: number): string => `${y}-${pad(m + 1)}-${pad(d)}`;

interface Cell {
  day: number;
  month: number;
  year: number;
  other: boolean;
  col: number;
}

function buildCells(y: number, m: number, sundayFirst: boolean): Cell[] {
  const first = new Date(y, m, 1);
  const off = sundayFirst ? first.getDay() : (first.getDay() + 6) % 7;
  const dim = new Date(y, m + 1, 0).getDate();
  const pdim = new Date(y, m, 0).getDate();
  const cells: Cell[] = [];
  for (let i = 0; i < 42; i++) {
    const col = i % 7;
    if (i < off) {
      const pm = new Date(y, m - 1, 1);
      cells.push({
        day: pdim - off + i + 1,
        month: pm.getMonth(),
        year: pm.getFullYear(),
        other: true,
        col,
      });
    } else if (i - off >= dim) {
      const nm = new Date(y, m + 1, 1);
      cells.push({
        day: i - off - dim + 1,
        month: nm.getMonth(),
        year: nm.getFullYear(),
        other: true,
        col,
      });
    } else {
      cells.push({ day: i - off + 1, month: m, year: y, other: false, col });
    }
  }
  return cells;
}

export const CalendarPane: React.FC = () => {
  const currentTime = useNowDate(60_000);
  const { settings } = useSettings();
  const { reminders } = useReminders();
  const a = useActions();
  const sundayFirst = settings.calendarFirstDay === 'sunday';
  const [view, setView] = useState(() => ({
    y: currentTime.getFullYear(),
    m: currentTime.getMonth(),
  }));
  const [sel, setSel] = useState(() =>
    isoOf(currentTime.getFullYear(), currentTime.getMonth(), currentTime.getDate()),
  );
  const todayIso = isoOf(currentTime.getFullYear(), currentTime.getMonth(), currentTime.getDate());
  const cells = useMemo(() => buildCells(view.y, view.m, sundayFirst), [view, sundayFirst]);
  const byDate = useMemo(() => {
    const map = new Map<string, typeof reminders>();
    for (const r of reminders) map.set(r.date, [...(map.get(r.date) ?? []), r]);
    return map;
  }, [reminders]);
  const weekend = (col: number) => (sundayFirst ? col === 0 || col === 6 : col > 4);
  const shift = (d: number) => {
    const n = new Date(view.y, view.m + d, 1);
    setView({ y: n.getFullYear(), m: n.getMonth() });
  };
  const goToday = () => {
    setView({ y: currentTime.getFullYear(), m: currentTime.getMonth() });
    setSel(todayIso);
  };
  const title = `${new Date(view.y, view.m, 1).toLocaleString('en', { month: 'long' })} ${view.y}`;
  const selDate = new Date(`${sel}T12:00:00`);
  const selLabel = `${selDate.getDate()} ${selDate.toLocaleString('en', { month: 'short' }).toLowerCase()}`;
  const nowKey = `${todayIso}T${pad(currentTime.getHours())}:${pad(currentTime.getMinutes())}`;
  const upcomingList = reminders
    .filter((r) => remindKey(r) >= nowKey)
    .sort((x, y) => remindKey(x).localeCompare(remindKey(y)));
  const next = upcomingList[0];
  const upcoming = upcomingList.length;
  return (
    <div className="cal">
      <div className="cal-h">
        <button
          type="button"
          className="kb"
          tabIndex={-1}
          aria-label="Previous month"
          onClick={() => shift(-1)}
        >
          ‹
        </button>
        <div className="t">{title}</div>
        <button
          type="button"
          className="kb"
          tabIndex={-1}
          aria-label="Next month"
          onClick={() => shift(1)}
        >
          ›
        </button>
        <button type="button" className="chip" tabIndex={-1} onClick={goToday}>
          today
        </button>
      </div>
      <div className="cal-g">
        {(sundayFirst ? WD_SUN : WD_MON).map((d, i) => (
          <div key={d} className={`wd${weekend(i) ? ' we' : ''}`}>
            {d}
          </div>
        ))}
        {cells.map((c) => {
          const iso = isoOf(c.year, c.month, c.day);
          const ev = byDate.has(iso);
          return (
            <button
              key={iso}
              type="button"
              tabIndex={-1}
              className={`day${c.other ? ' o' : ''}${weekend(c.col) && !c.other ? ' we' : ''}${ev ? ' ev' : ''}${iso === todayIso ? ' today' : ''}${iso === sel ? ' sel' : ''}`}
              onClick={() => {
                setSel(iso);
                if (c.other) setView({ y: c.year, m: c.month });
              }}
            >
              {c.day}
            </button>
          );
        })}
      </div>
      <div className="rm-bar">
        <button
          type="button"
          className="rm-next it"
          tabIndex={-1}
          title="open reminders"
          aria-label="Next up — open reminders"
          onClick={() => a.openRemind(sel)}
        >
          <span className="rl">next up</span>
          {next ? (
            <>
              <b>{relDay(next.date, currentTime)}</b>
              <span className="rt">{next.time || '09:00'}</span>
              <span className="rx">{next.text}</span>
              {upcoming > 1 ? <span className="dim">+{upcoming - 1}</span> : null}
            </>
          ) : (
            <span className="dim">no reminders yet — click or press r</span>
          )}
        </button>
        <button
          type="button"
          className="kb primary"
          tabIndex={-1}
          title={`add a reminder for ${selLabel}`}
          onClick={() => a.openRemind(sel)}
        >
          + remind
        </button>
      </div>
    </div>
  );
};

/* ── now playing (compact) ── */
export const MiniMediaPane: React.FC = () => {
  const { media, isMusicPlaying, lyrics, lyricsStatus } = useData();
  const position = usePosition();
  const { duration } = usePlay();
  const { settings } = useSettings();
  const a = useActions();
  const idx =
    lyricsStatus === 'ready' ? lyricIndexAt(lyrics, position - settings.lyricOffsetMs / 1000) : -1;
  return (
    <div className="col mini">
      <div className="cvw">
        <LiveCanvas draw={drawBars} label="Audio spectrum" />
      </div>
      <div className="ttl" style={{ marginTop: 6 }}>
        {media.title}
      </div>
      <div className="ma">{media.artist}</div>
      <div className="seekrow">
        <span>{fmtTime(position)}</span>
        <Seek position={position} duration={duration} onSeek={a.seek} />
        <span>{duration > 0 ? fmtTime(duration) : '–:––'}</span>
      </div>
      <div className="ctl">
        <button
          type="button"
          className="kb"
          tabIndex={-1}
          aria-label="Previous track"
          onClick={a.prev}
        >
          ⏮
        </button>
        <button
          type="button"
          className="kb primary"
          tabIndex={-1}
          aria-label={isMusicPlaying ? 'Pause' : 'Play'}
          onClick={a.playPause}
        >
          {isMusicPlaying ? '⏸' : '▶'}
        </button>
        <button type="button" className="kb" tabIndex={-1} aria-label="Next track" onClick={a.next}>
          ⏭
        </button>
      </div>
      <div className="lyr1">
        {idx >= 0 ? `♪ ${lyrics[idx].text}` : lyricsStatus === 'ready' ? '♪ …' : ''}
      </div>
    </div>
  );
};

/* ── toggles ── */
export const CapiPane: React.FC = () => {
  const { caffeineActive, dndActive } = useData();
  const a = useActions();
  return (
    <div className="capi">
      <Capi />
      <div className="col f1">
        <Tgl on={caffeineActive} label="awake" hint="stay on" onToggle={a.toggleAwake} />
        <Tgl on={dndActive} label="dnd" hint="quiet" onToggle={a.toggleDnd} />
        <Tgl on={false} label="snip" hint="capture" onToggle={a.snip} />
      </div>
    </div>
  );
};

/* ── quick launch ── */
export const DockPane: React.FC = () => {
  const { installedApps, stats } = useData();
  const { pinnedIds } = useMeta();
  const { settings } = useSettings();
  const a = useActions();
  const running = useMemo(
    () => runningIds(installedApps, stats.top_processes),
    [installedApps, stats.top_processes],
  );
  const apps = dockApps(pinnedIds, installedApps, settings.customApps);
  return (
    <div className="dock">
      {apps.map((app, i) => (
        <button
          key={app.id}
          type="button"
          tabIndex={-1}
          className={`tile${running.has(app.id) ? ' run' : ''}`}
          title={app.name}
          data-app={app.id}
          onClick={() => a.launch(app)}
        >
          <span className="g">
            <AppGlyph app={app} />
          </span>
          <span className="n">{app.name}</span>
          <span className="kk">F{i + 1}</span>
        </button>
      ))}
      {apps.length < 6 ? (
        <button
          type="button"
          tabIndex={-1}
          className="tile add"
          title="open apps and press ⌂ on an app to add it"
          aria-label="Add a quick launch app"
          onClick={() => {
            a.goWs(APPS_WS);
            a.msg('press ⌂ on an app to add it to quick launch');
          }}
        >
          <span className="g">+</span>
          <span className="n">add</span>
          <span className="kk">apps</span>
        </button>
      ) : null}
    </div>
  );
};

/* ── volume / mic / brightness ── */
export const VolumePane: React.FC = () => {
  const { volume, micVolume, micMuted, brightness } = useData();
  const { settings } = useSettings();
  const a = useActions();
  const showMic = settings.showMicSlider !== false;
  const showBright = settings.enableBrightnessSlider === true;
  const rows = 1 + (showMic ? 1 : 0) + (showBright ? 1 : 0);
  return (
    <div
      className={`col vols${rows > 2 ? ' tight' : ''}`}
      style={{ justifyContent: 'center', height: '100%', gap: 4 }}
    >
      <div className={`volrow it${volume === 0 ? ' m' : ''}`}>
        <span className="nm">vol</span>
        <Slider
          value={volume}
          min={0}
          max={100}
          step={5}
          label="Master volume"
          onChange={a.setVolume}
        />
        <span className="vl">{volume}%</span>
        <button
          type="button"
          tabIndex={-1}
          className="mm"
          title="mute / unmute (m)"
          aria-label={volume === 0 ? 'Unmute volume' : 'Mute volume'}
          onClick={a.toggleMute}
        >
          ♪
        </button>
      </div>
      {showMic ? (
        <div className={`volrow it${micMuted ? ' m' : ''}`}>
          <span className="nm">mic</span>
          <Slider
            value={micVolume}
            min={0}
            max={100}
            step={5}
            label="Microphone volume"
            onChange={a.setMic}
          />
          <span className="vl">{micMuted ? 'mute' : `${micVolume}%`}</span>
          <button
            type="button"
            tabIndex={-1}
            className="mm"
            title="mute / unmute microphone"
            aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-pressed={micMuted}
            onClick={a.toggleMicMute}
          >
            ●
          </button>
        </div>
      ) : null}
      {showBright ? (
        <div className="volrow it">
          <span className="nm">lum</span>
          <Slider
            value={brightness}
            min={0}
            max={100}
            step={5}
            label="Monitor brightness"
            onChange={a.setBrightness}
          />
          <span className="vl">{Math.round(brightness)}%</span>
          <span className="mm-sp" />
        </div>
      ) : null}
    </div>
  );
};
