import { useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  type CalendarEvent,
  formatEventTime,
  isoDate,
  useCalendarEvents,
} from '../calendar-events';
import { weatherGlyph } from '../format';
import { Icon } from '../icons';
import { useLive } from '../live';
import { ReminderTrigger } from '../reminders';
import { useTimer } from '../timer';
import type { CssVars } from '../types';
import { Chip, Hd, Ring } from '../ui';
import { formatClock } from '../viz';

/* ---------------------------------------------------------------- calendar */

const WEEK_MONDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
const WEEK_SUNDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

interface Cell {
  key: string;
  day: number;
  other: boolean;
  today: boolean;
  event: boolean;
}

function buildMonth(offset: number, sundayFirst: boolean, events: readonly CalendarEvent[]) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const year = first.getFullYear();
  const month = first.getMonth();
  const lead = sundayFirst ? first.getDay() : (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const previousDays = new Date(year, month, 0).getDate();
  const withEvents = new Set(events.map((e) => e.date));
  const cells: Cell[] = [];
  for (let i = 0; i < 42; i++) {
    const n = i - lead + 1;
    if (n < 1) {
      cells.push({ key: `p${i}`, day: previousDays + n, other: true, today: false, event: false });
    } else if (n > days) {
      cells.push({ key: `n${i}`, day: n - days, other: true, today: false, event: false });
    } else {
      const iso = isoDate(new Date(year, month, n));
      cells.push({
        key: iso,
        day: n,
        other: false,
        today: offset === 0 && n === now.getDate(),
        event: withEvents.has(iso),
      });
    }
  }
  return {
    title: first.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    cells,
  };
}

export function CalendarWidget() {
  const { settings } = useSettings();
  const events = useCalendarEvents();
  const [offset, setOffset] = useState(0);
  const sundayFirst = settings.calendarFirstDay === 'sunday';
  const month = useMemo(
    () => buildMonth(offset, sundayFirst, events),
    [offset, sundayFirst, events],
  );
  const today = isoDate(new Date());
  const agenda = events
    .filter((e) => e.date === today)
    .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))
    .slice(0, 3);

  return (
    <>
      <div className="cal-h">
        <span className="cal-ic">
          <Icon name="calendar" />
        </span>
        <b>{month.title}</b>
        <button
          type="button"
          className="rb"
          aria-label="Previous month"
          onClick={() => setOffset((n) => n - 1)}
        >
          <Icon name="chevl" />
        </button>
        <button
          type="button"
          className="rb"
          aria-label="Next month"
          onClick={() => setOffset((n) => n + 1)}
        >
          <Icon name="chevr" />
        </button>
        <ReminderTrigger className="rb rem-add">
          <Icon name="plus" />
        </ReminderTrigger>
      </div>
      <div className="cal-wrap">
        <div className="cal">
          {(sundayFirst ? WEEK_SUNDAY : WEEK_MONDAY).map((d) => (
            <em key={d}>{d}</em>
          ))}
          {month.cells.map((c) => (
            <span
              key={c.key}
              className={[c.other ? 'o' : '', c.today ? 'today' : '', c.event ? 'ev' : '']
                .filter(Boolean)
                .join(' ')}
            >
              {c.day}
            </span>
          ))}
        </div>
        <div className="agenda v-L">
          <div className="wt agenda-h">Today</div>
          {agenda.length === 0 ? (
            <ReminderTrigger className="ag ag-add" label="Add a reminder">
              <i />
              <div>
                <b>Nothing scheduled</b>
                <small>Tap to add a reminder</small>
              </div>
            </ReminderTrigger>
          ) : (
            agenda.map((e) => (
              <div key={e.id} className="ag">
                <i />
                <div>
                  <b>{e.text}</b>
                  <small>{formatEventTime(e.time, settings.clockFormat === '12h')}</small>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- world clock */

const ZONES: ReadonlyArray<readonly [string, string | undefined]> = [
  ['Local', undefined],
  ['New York', 'America/New_York'],
  ['London', 'Europe/London'],
  ['Tokyo', 'Asia/Tokyo'],
  ['Sydney', 'Australia/Sydney'],
];

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string | undefined, twelveHour: boolean): Intl.DateTimeFormat {
  const key = `${zone ?? 'local'}|${twelveHour}`;
  let f = formatters.get(key);
  if (!f) {
    f = twelveHour
      ? new Intl.DateTimeFormat('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
          timeZone: zone,
        })
      : new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: zone,
        });
    formatters.set(key, f);
  }
  return f;
}

/** Fraction of the local day elapsed in `zone` (drives the sun marker). */
function dayFraction(now: Date, zone: string | undefined): number {
  const parts = formatter(zone, false).format(now).split(':');
  return (Number(parts[0]) + Number(parts[1]) / 60) / 24;
}

export function ClockWidget() {
  const now = useLive((p) => p.currentTime);
  const place = useLive((p) => p.weather.locationName);
  const { settings } = useSettings();
  const twelve = settings.clockFormat === '12h';
  const local = place && place !== 'Weather unavailable' ? place : 'Local';
  return (
    <>
      <Hd
        icon="clock"
        label="Time"
        sp={
          <>
            <Chip>
              {now.toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </Chip>
            <ReminderTrigger className="rb rem-add">
              <Icon name="plus" />
            </ReminderTrigger>
          </>
        }
      />
      <div className="zs">
        {ZONES.map(([name, zone], i) => {
          const dn: CssVars = { '--d': `${dayFraction(now, zone) * 100}%` };
          return (
            <div key={name} className={i === 0 ? 'z' : i < 3 ? 'z v-ML' : 'z v-L'}>
              <small>{i === 0 ? local : name}</small>
              <b>{formatter(zone, twelve).format(now)}</b>
              <div className="dn" style={dn} />
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- weather */

export function WeatherWidget() {
  const weather = useLive((p) => p.weather);
  const loading = useLive((p) => p.weatherLoading);
  const refresh = useLive((p) => p.onRefreshWeather);
  const known = weather.code >= 0 && weather.isLive;
  const hourly = weather.hourly;
  const temps = hourly.map((h) => h.temp);
  const mn = Math.min(...temps);
  const mx = Math.max(...temps);
  const glyph = weatherGlyph(weather.code);
  if (!weather.isLive) {
    return (
      <>
        <Hd icon="pin" label={weather.locationName} />
        <button type="button" className="wx-off" disabled={loading} onClick={refresh}>
          <Icon name="refresh" />
          <span>{loading ? 'Refreshing…' : 'Weather unavailable — tap to retry'}</span>
        </button>
      </>
    );
  }
  return (
    <>
      <Hd
        icon="pin"
        label={weather.locationName}
        sp={<Chip ac>{weather.condition}</Chip>}
        spClass="v-ML"
      />
      <div className="wx">
        <div className="wx-ic">
          <Icon name={glyph} />
        </div>
        <div>
          <div className="wx-t">
            {known ? weather.temp : '--'}
            <sup>°</sup>
          </div>
          <div className="sub v-S">
            {weather.condition} · {known ? `${weather.low}°/${weather.high}°` : '—'}
          </div>
        </div>
        <div className="wx-d v-ML">
          <span>
            Feels <b>{known ? `${weather.feelsLike}°` : '--'}</b>
          </span>
          <span>
            Wind <b>{known ? `${weather.windSpeed} ${weather.windUnit}` : '--'}</b>
          </span>
          <span>
            Humidity <b>{known ? `${weather.humidity}%` : '--'}</b>
          </span>
        </div>
      </div>
      <div className="wx-hr v-M">
        {hourly.map((h) => {
          const bar: CssVars = { height: `${8 + ((h.temp - mn) / (mx - mn || 1)) * 30}px` };
          return (
            <div key={h.time}>
              <i style={bar} />
              {h.time}
            </div>
          );
        })}
      </div>
      <div className="wx-days v-L">
        {weather.daily.slice(0, 5).map((d) => (
          <div key={d.day}>
            {d.day.toUpperCase()}
            <Icon name={weatherGlyph(d.code)} />
            <b>{d.tempMax}°</b>
            <span className="dim-lo">{d.tempMin}°</span>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- timer */

function TimerControls() {
  const timer = useTimer();
  return (
    <div className="tm-ctl">
      <button type="button" className="rb" aria-label="Reset timer" onClick={timer.reset}>
        <Icon name="refresh" />
      </button>
      <button
        type="button"
        className="rb pl tm-play"
        aria-label={timer.run ? 'Pause timer' : 'Start timer'}
        onClick={timer.toggle}
      >
        <Icon name={timer.run ? 'pause' : 'play'} />
      </button>
      <button type="button" className="rb" aria-label="Skip phase" onClick={timer.skip}>
        <Icon name="next" />
      </button>
    </div>
  );
}

export function TimerWidget() {
  const timer = useTimer();
  const time = formatClock(Math.ceil(timer.left));
  return (
    <>
      <Hd
        icon="timer"
        label="Pomodoro"
        sp={<Chip ac>{timer.mode === 'focus' ? 'Focus' : 'Break'}</Chip>}
      />
      <div className="tm">
        <div className="tm-s v-S">
          <b>{time}</b>
          <TimerControls />
        </div>
        <div className="tm-ring v-ML">
          <Ring value={(timer.left / timer.total) * 100} />
          <div>
            <b>{time}</b>
          </div>
        </div>
        <div className="tm-side v-ML">
          <div className="dots v-L">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} className={i < timer.sess ? 'on' : ''} />
            ))}
          </div>
          <TimerControls />
          <div className="dots v-L dots-presets">
            {[15, 25, 50].map((m) => (
              <button key={m} type="button" className="chip" onClick={() => timer.preset(m)}>
                {m}m
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
