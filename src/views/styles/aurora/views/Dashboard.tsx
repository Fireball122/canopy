import type React from 'react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import {
  type BatteryStatus,
  type InstalledAppItem,
  launchApp,
  type MediaInfo,
  type SystemStats,
  toggleCaffeine,
  toggleDnd,
  triggerScreenSnip,
} from '../../../../services/hostBridge';
import type { WeatherData } from '../../../../services/weather';
import { useReminders } from '../../useReminders';
import { css } from '../color';
import { useThrottled, useUpcomingReminders, weatherIcon } from '../hooks';
import { Ic } from '../icons';
import { resolveQuickApps } from '../quickApps';
import { useCanvasView, useFrame, useValueStore, type ValueStore } from '../runtime';
import { Slider } from '../Slider';
import { type AuroraHandlers, formatRate, rise, type TabId, type ToastFn } from '../shared';
import { Reminders } from './Reminders';

export interface DashboardProps {
  stats: SystemStats;
  media: MediaInfo;
  artwork: string | null;
  playing: boolean;
  volume: number;
  micVolume: number;
  micMuted: boolean;
  battery: BatteryStatus | null;
  apps: InstalledAppItem[];
  weather: WeatherData;
  now: Date;
  duration: number;
  caffeineActive: boolean;
  dndActive: boolean;
  handlers: AuroraHandlers;
  position: ValueStore<number>;
  go: (tab: TabId) => void;
  toast: ToastFn;
}

const WEEKDAYS_MON = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

function greeting(h: number): string {
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Hairline that fills over the minute; written straight to the DOM so it never re-renders. */
const SecondsLine: React.FC = () => {
  const bar = useRef<HTMLElement>(null);
  const open = usePanelOpen();
  useEffect(() => {
    const paint = () => {
      const d = new Date();
      bar.current?.style.setProperty(
        '--s',
        ((d.getSeconds() + d.getMilliseconds() / 1000) / 60).toFixed(3),
      );
    };
    paint();
    if (!open) return undefined;
    const id = window.setInterval(paint, 250);
    return () => window.clearInterval(id);
  }, [open]);
  return (
    <div className="au-secline au-rise" style={rise(2)}>
      <i ref={bar} />
    </div>
  );
};

const MiniProgress: React.FC<{ position: ValueStore<number>; duration: number }> = ({
  position,
  duration,
}) => {
  const pos = useValueStore(position);
  const p = duration > 0 ? Math.min(1, Math.max(0, pos / duration)) : 0;
  return (
    <div className="mini-prog" style={{ '--p': p } as CSSProperties}>
      <i />
    </div>
  );
};

const MiniBars: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useCanvasView(ref);
  useFrame((engine) => {
    const v = view.current;
    if (!v) return;
    const { ctx, w, h } = v;
    const n = 26;
    const gap = 3;
    const bw = (w - gap * (n - 1)) / n;
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, css(engine.cur.vis[0]));
    g.addColorStop(0.5, css(engine.cur.vis[1]));
    g.addColorStop(1, css(engine.cur.vis[2]));
    ctx.fillStyle = g;
    for (let i = 0; i < n; i++) {
      const val = engine.fft[Math.floor((i / n) * 34)];
      const bh = Math.max(2, val * h * 1.1);
      ctx.beginPath();
      ctx.roundRect(i * (bw + gap), h - bh, bw, bh, bw / 2);
      ctx.fill();
    }
  });
  return <canvas ref={ref} aria-hidden="true" tabIndex={-1} />;
};

export const Dashboard: React.FC<DashboardProps> = ({
  stats,
  media,
  artwork,
  playing,
  volume,
  micVolume,
  micMuted,
  battery,
  apps,
  weather,
  now,
  duration,
  caffeineActive,
  dndActive,
  handlers,
  position,
  go,
  toast,
}) => {
  const { settings } = useSettings();
  const h24 = settings.clockFormat === '24h';
  const hours = now.getHours();
  const hh = h24 ? String(hours).padStart(2, '0') : String(hours % 12 || 12);
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';

  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' });
  const monthDay = now.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

  const { reminders, add: addReminder, remove: removeReminder } = useReminders();
  const upcoming = useUpcomingReminders(reminders, now);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const closeReminders = useCallback(() => setRemindersOpen(false), []);
  const reminder = upcoming[0];
  let nextEv = 'Nothing scheduled';
  if (reminder) {
    const mins = Math.round((reminder.at.getTime() - now.getTime()) / 60000);
    const clock = reminder.at.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: !h24,
    });
    if (!reminder.timed) {
      nextEv = `${reminder.text} · ${reminder.at.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
    } else if (mins < 24 * 60) {
      const hrs = Math.floor(mins / 60);
      nextEv = `${reminder.text} · ${clock} · in ${hrs ? `${hrs} h ` : ''}${mins % 60} m`;
    } else {
      nextEv = `${reminder.text} · ${reminder.at.toLocaleDateString(undefined, { weekday: 'short' })} ${clock}`;
    }
  }

  // Week strip, honouring the calendar's first-day setting.
  const mondayFirst = settings.calendarFirstDay !== 'sunday';
  const dow = mondayFirst ? (now.getDay() + 6) % 7 : now.getDay();
  const start = new Date(now);
  start.setDate(now.getDate() - dow);
  const names = mondayFirst ? WEEKDAYS_MON : ['SU', ...WEEKDAYS_MON.slice(0, 6)];
  const week = names.map((name, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return { name, day: d.getDate(), today: i === dow };
  });

  const sendVolume = useThrottled((v: number) => handlers.onVolumeChange(Math.round(v * 100)), 70);
  const sendMic = useThrottled((v: number) => handlers.onMicLevelChange(Math.round(v * 100)), 70);
  const quick = settings.showQuickAppsDock === false ? [] : resolveQuickApps(settings, apps);
  const showMic = settings.showMicSlider !== false;
  const showBattery = settings.showBatteryChip !== false && Boolean(battery?.has_battery);

  const onLaunch = async (label: string, path: string) => {
    try {
      if (!(await launchApp(path))) toast(`Could not launch ${label}`);
    } catch (err) {
      console.warn('[aurora] quick launch failed', err);
      toast(`Could not launch ${label}`);
    }
  };

  const onAwake = async () => {
    try {
      const res = await toggleCaffeine();
      handlers.setCaffeineActive(res.enabled);
      toast(`Staying awake ${res.enabled ? 'on' : 'off'}`);
    } catch (err) {
      console.warn('[aurora] caffeine toggle failed', err);
      toast('Could not change Awake');
    }
  };
  const onDnd = async () => {
    try {
      const res = await toggleDnd();
      handlers.setDndActive(res.enabled);
      toast(`Do not disturb ${res.enabled ? 'on' : 'off'}`);
    } catch (err) {
      console.warn('[aurora] DND toggle failed', err);
      handlers.setDndActive(!dndActive);
    }
  };
  const onSnip = async () => {
    try {
      await triggerScreenSnip();
      toast('Snip · select a region');
    } catch (err) {
      console.warn('[aurora] screen snip failed', err);
      toast('Could not start Snip');
    }
  };

  const hasWeather = settings.showWeatherWidget !== false;
  const city = weather.locationName.split(',')[0] || 'Weather';
  const WeatherGlyph = weatherIcon(weather.code);
  const down = formatRate(stats.net_down_kbps);
  const hasTrack = Boolean(media.title) && media.title !== 'No Media Playing';
  const cover = artwork
    ? ({ '--au-cover': `url(${JSON.stringify(artwork)})` } as CSSProperties)
    : undefined;

  return (
    <>
      <div className="au-dl">
        <div>
          <div className="au-eyebrow au-rise" style={rise(0)}>
            <span className="au-live-dot" />
            <span>{greeting(hours)}</span> · <b>{stats.username || 'You'}</b>
            {showBattery && battery && (
              <span
                className="au-chip au-batt"
                title={battery.charging ? 'Charging' : 'On battery'}
              >
                <Ic n="battery" />
                {Math.round(battery.percent)}%{battery.charging ? ' · charging' : ''}
              </span>
            )}
          </div>
          <div className="au-clock au-rise" style={rise(1)}>
            <span>{hh}</span>
            <span className="col">:</span>
            <span>{mm}</span>
            {!h24 && <span className="ap">{ampm}</span>}
          </div>
          <SecondsLine />
          <div className="au-dateline au-rise" style={rise(3)}>
            {weekday} <span>{monthDay}</span>
          </div>
          <button
            type="button"
            className={`au-nextev au-rise${remindersOpen ? ' open' : ''}`}
            style={rise(4)}
            aria-haspopup="dialog"
            aria-expanded={remindersOpen}
            aria-label={`${nextEv}. Set a reminder`}
            onClick={() => setRemindersOpen((v) => !v)}
          >
            <i />
            <span className="tx">{nextEv}</span>
            <span className="add">
              <Ic n="plus" />
              Reminder
            </span>
          </button>
        </div>
        <div>
          <div className="au-week au-rise" style={rise(5)}>
            {week.map((d) => (
              <div key={d.name} className={`au-wd${d.today ? ' today' : ''}`}>
                {d.name}
                <b>{d.day}</b>
              </div>
            ))}
          </div>
          <div className="au-toggles au-rise" style={rise(6)}>
            <button
              type="button"
              className={`au-pill${caffeineActive ? ' on' : ''}`}
              aria-pressed={caffeineActive}
              onClick={() => void onAwake()}
            >
              <Ic n="coffee" />
              Awake
            </button>
            <button
              type="button"
              className={`au-pill${dndActive ? ' on' : ''}`}
              aria-pressed={dndActive}
              onClick={() => void onDnd()}
            >
              <Ic n="moon" />
              Do not disturb
            </button>
            <button type="button" className="au-pill" onClick={() => void onSnip()}>
              <Ic n="scissors" />
              Snip
            </button>
          </div>
        </div>
      </div>

      {remindersOpen && (
        <>
          <div className="au-rm-scrim" aria-hidden="true" onClick={closeReminders} />
          <Reminders
            upcoming={upcoming}
            now={now}
            h24={h24}
            onAdd={addReminder}
            onRemove={removeReminder}
            onClose={closeReminders}
          />
        </>
      )}

      <div className="au-dr">
        <div className="au-card au-c-now hov au-rise" style={rise(1)}>
          <button
            type="button"
            className="au-hit"
            aria-label="Open media"
            onClick={() => go('media')}
          />
          <div className="cv" style={cover}>
            {artwork ? <img src={artwork} alt="" /> : <div className="ph" />}
          </div>
          <div className="tx">
            <div className="au-eyebrow">
              <span>{hasTrack ? (playing ? 'Playing' : 'Paused') : 'Idle'}</span>
            </div>
            <div className="tt">{hasTrack ? media.title : 'Nothing playing'}</div>
            <div className="ar">{hasTrack ? media.artist : 'Start something in your player'}</div>
            <div className="bars">
              <MiniBars />
              <button
                type="button"
                className="au-pill accent"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={(e) => {
                  e.stopPropagation();
                  handlers.onPlayPause();
                }}
              >
                <Ic n={playing ? 'pause' : 'play'} fill />
              </button>
            </div>
          </div>
          <MiniProgress position={position} duration={duration} />
        </div>

        <div className={`au-row2${hasWeather ? '' : ' solo'}`}>
          {hasWeather && (
            <button
              type="button"
              className="au-card au-c-w hov au-rise"
              style={rise(2)}
              onClick={() => go('weather')}
            >
              <div className="au-eyebrow">{city}</div>
              <div className="sun">
                <Ic n={WeatherGlyph} />
              </div>
              <div className="big">{weather.isLive ? `${weather.temp}°` : '--'}</div>
              <div className="cond">{weather.condition}</div>
              {weather.isLive && (
                <div className="hl">
                  H {weather.high}° · L {weather.low}°
                </div>
              )}
            </button>
          )}
          <button
            type="button"
            className="au-card au-c-s hov au-rise"
            style={rise(3)}
            onClick={() => go('performance')}
          >
            <div className="au-eyebrow">System</div>
            <div className="rg">
              <svg
                className="au-ring"
                viewBox="0 0 64 64"
                width="62"
                height="62"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="au-g-sys" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" style={{ stopColor: 'var(--au-accent)' }} />
                    <stop offset="1" style={{ stopColor: 'var(--au-c2)' }} />
                  </linearGradient>
                </defs>
                <circle className="t" cx="32" cy="32" r="27" strokeWidth="4" />
                <circle
                  className="v"
                  cx="32"
                  cy="32"
                  r="27"
                  strokeWidth="4"
                  stroke="url(#au-g-sys)"
                  pathLength="100"
                  strokeDasharray="100"
                  strokeDashoffset={100 - Math.min(100, Math.max(0, stats.cpu_usage))}
                />
              </svg>
              <div className="v">{Math.round(stats.cpu_usage)}</div>
            </div>
            <div className="ln">
              <span>RAM</span>
              <b>{Math.round(stats.ram_usage)}%</b>
            </div>
            <div className="ln">
              <span>Down</span>
              <b>
                {down.unit === 'MB/s' ? down.value : Math.round(stats.net_down_kbps)} {down.unit}
              </b>
            </div>
          </button>
        </div>

        <div className={`au-card au-volpill au-rise${showMic ? ' two' : ''}`} style={rise(4)}>
          <div className="vr">
            <Ic n="vol" />
            <Slider
              value={volume / 100}
              label="Master volume"
              onInput={sendVolume}
              onCommit={(v) => handlers.onVolumeChange(Math.round(v * 100))}
            />
            <output>{Math.round(volume)}</output>
          </div>
          {showMic && (
            <div className="vr">
              <button
                type="button"
                className={`mute${micMuted ? ' on' : ''}`}
                aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={micMuted}
                onClick={() => handlers.onMicMuteToggle()}
              >
                <Ic n="mic" />
              </button>
              <Slider
                value={micMuted ? 0 : micVolume / 100}
                label="Microphone level"
                onInput={sendMic}
                onCommit={(v) => handlers.onMicLevelChange(Math.round(v * 100))}
              />
              <output>{micMuted ? 'off' : Math.round(micVolume)}</output>
            </div>
          )}
        </div>

        {quick.length > 0 && (
          <div className="au-dock au-rise" style={rise(5)} role="group" aria-label="Quick launch">
            {quick.map((q) => (
              <button
                key={q.id}
                type="button"
                className="au-dock-b"
                title={`Launch ${q.label}`}
                aria-label={`Launch ${q.label}`}
                onClick={() => void onLaunch(q.label, q.path)}
              >
                {q.iconUrl ? <img src={q.iconUrl} alt="" /> : <Ic n={q.icon} />}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
};
