import { useEffect, useMemo, useRef } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { launchWithDroplet, resolveQuickApps } from '../apps';
import { isoDay, nextEvent, useCalendarEvents } from '../calendar';
import { drawRadial } from '../canvasFx';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { type CssVars, clamp, fmtTime, SCENE_APPS, sparkPath } from '../model';
import { Slider } from '../Slider';
import { lyricIndexAt } from '../useLyrics';
import { useSeek } from '../useSeek';
import { isSunny, weatherIcon } from '../wx';

const WEEK_MON = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const WEEK_SUN = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

interface SceneProps {
  active: boolean;
}

export const DashboardScene = ({ active }: SceneProps) => {
  const { settings } = useSettings();
  const {
    data,
    actions,
    track,
    lyrics,
    hist,
    audio,
    accent,
    scale,
    mode,
    getTime,
    registerFrame,
    goTab,
    notify,
    setMasterVolume,
  } = useIsland();
  const { stats, weather, currentTime, installedApps } = data;
  const radialRef = useRef<HTMLCanvasElement>(null);
  const lyricRef = useRef<HTMLSpanElement>(null);
  const seek = useSeek(active);
  const duration = track.duration;
  const visible = active && mode === 'full';

  // radial spectrum + live lyric line
  useEffect(() => {
    if (!visible) return;
    let n = 0;
    return registerFrame(() => {
      const canvas = radialRef.current;
      if (canvas) {
        const t = getTime();
        const q = (window.devicePixelRatio || 1) * scale.current;
        drawRadial(canvas, audio.current.fft, accent.current, duration > 0 ? t / duration : 0, q);
      }
      n += 1;
      if (n % 3 === 0 && lyricRef.current) {
        const offset = (settings.lyricOffsetMs ?? 0) / 1000;
        const idx = lyrics.synced ? lyricIndexAt(lyrics.lines, getTime() - offset) : -1;
        const text = idx >= 0 ? lyrics.lines[idx].text : '♪';
        if (lyricRef.current.textContent !== text) lyricRef.current.textContent = text;
      }
    });
  }, [
    visible,
    registerFrame,
    getTime,
    scale,
    audio,
    accent,
    duration,
    lyrics,
    settings.lyricOffsetMs,
  ]);

  /* quick launch */
  const quick = useMemo(() => {
    const picked = resolveQuickApps(settings.pinnedApps ?? [], settings.customApps, 5);
    if (picked.length >= 5) return picked;
    const used = new Set(picked.map((p) => p.path.toLowerCase()));
    for (const app of installedApps) {
      if (picked.length >= 5) break;
      if (used.has(app.path.toLowerCase())) continue;
      picked.push({
        id: app.id,
        label: app.name,
        icon: 'window',
        path: app.path || app.name,
        iconUrl: app.icon_data_url,
      });
    }
    return picked;
  }, [settings.pinnedApps, settings.customApps, installedApps]);

  /* calendar */
  const minuteKey = Math.floor(currentTime.getTime() / 60000);
  const events = useCalendarEvents(minuteKey);
  const upcoming = useMemo(() => nextEvent(events, currentTime), [events, currentTime]);
  const eventDays = useMemo(() => new Set(events.map((e) => e.date)), [events]);
  const upcomingSub = useMemo(() => {
    if (!upcoming) return { sub: 'Nothing scheduled', width: 0 };
    const minutes = Math.max(
      0,
      Math.round((upcoming.at.getTime() - currentTime.getTime()) / 60000),
    );
    const clock = `${String(upcoming.at.getHours()).padStart(2, '0')}:${String(upcoming.at.getMinutes()).padStart(2, '0')}`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const when =
      minutes < 24 * 60
        ? `in ${h ? `${h}h ` : ''}${String(m).padStart(2, '0')}m`
        : upcoming.at.toLocaleDateString('en', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          });
    return { sub: `${clock} · ${when}`, width: clamp(100 - (minutes / 120) * 100, 6, 100) };
  }, [upcoming, currentTime]);

  const firstDay = settings.calendarFirstDay === 'sunday' ? 0 : 1;
  const week = useMemo(() => {
    const start = new Date(currentTime);
    start.setHours(12, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() - firstDay + 7) % 7));
    const labels = firstDay === 1 ? WEEK_MON : WEEK_SUN;
    const today = isoDay(currentTime);
    return labels.map((label, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = isoDay(d);
      return { label, day: d.getDate(), today: iso === today, has: eventDays.has(iso) };
    });
  }, [currentTime, firstDay, eventDays]);

  const monthLabel = currentTime.toLocaleString('en', { month: 'short' }).toUpperCase();
  const ram = hist.ram;
  const ramMin = Math.min(...ram) - 0.3;
  const ramMax = Math.max(...ram) + 0.3;
  const wxIcon = weatherIcon(weather.code);

  return (
    <div className="dash">
      <div className="dash-l">
        <div className="card hero">
          <div className="viz-wrap">
            <canvas ref={radialRef} aria-hidden="true" tabIndex={-1} />
            <div className="disc" />
          </div>
          <div className="h-info">
            <div className="eyebrow">
              <i className="live" />
              Now playing
              <span className="src">{track.source}</span>
            </div>
            <h2>{track.title}</h2>
            <div className="artist">{track.artist || '—'}</div>
            <div className="lyric-now">
              <Icon name="mic2" size={13} />
              <span ref={lyricRef}>♪</span>
            </div>
            <div className="prog">
              <span ref={seek.curRef}>0:00</span>
              <Slider
                label="Seek"
                variant="thin"
                sliderRef={seek.sliderRef}
                onChange={seek.onChange}
                onCommit={seek.onCommit}
                onDragEnd={seek.onDragEnd}
                onNudge={seek.onNudge}
              />
              <span>{fmtTime(duration)}</span>
            </div>
            <div className="ctl">
              <button type="button" className="rbtn" aria-label="Previous" onClick={actions.prev}>
                <Icon name="prev" size={15} className="fill" />
              </button>
              <button
                type="button"
                className="pbtn"
                aria-label={data.isMusicPlaying ? 'Pause' : 'Play'}
                onClick={actions.playPause}
              >
                <Icon name={data.isMusicPlaying ? 'pause' : 'play'} size={20} className="fill" />
              </button>
              <button type="button" className="rbtn" aria-label="Next" onClick={actions.next}>
                <Icon name="next" size={15} className="fill" />
              </button>
            </div>
          </div>
        </div>
        <div className="card qlaunch">
          <div className="eyebrow">Quick launch</div>
          {quick.map((app) => (
            <button
              type="button"
              key={`${app.id}-${app.path}`}
              className="qb"
              title={app.label}
              aria-label={`Launch ${app.label}`}
              onClick={() =>
                void launchWithDroplet(
                  { path: app.path, label: app.label, sub: 'Quick launch', icon: app.icon },
                  notify,
                  false,
                )
              }
            >
              {app.iconUrl ? <img src={app.iconUrl} alt="" /> : <Icon name={app.icon} size={17} />}
            </button>
          ))}
          <button
            type="button"
            className="qb add"
            title="Add from Apps"
            aria-label="Add from Apps"
            onClick={() => goTab(SCENE_APPS)}
          >
            <Icon name="plus" size={15} />
          </button>
        </div>
      </div>

      <div className="dash-r">
        <div className="pair">
          <div className="card chip hov">
            <div className="eyebrow">{weather.locationName || 'Weather'}</div>
            <div className={`wx-ico${isSunny(weather.code) ? '' : ' cloud'}`}>
              <Icon name={wxIcon} size={30} />
            </div>
            <div className="big">
              {weather.isLive ? Math.round(weather.temp) : '—'}
              <small>{weather.unitSymbol}</small>
            </div>
            <div className="sub">
              {weather.isLive
                ? `${weather.condition} · ${Math.round(weather.low)}° / ${Math.round(weather.high)}°`
                : 'No station data'}
            </div>
          </div>
          <div className="card chip ev hov">
            <div className="eyebrow">Next up</div>
            <div className="ev-t">{upcoming?.text ?? 'No events'}</div>
            <div>
              <div className="sub" style={{ marginBottom: 6 }}>
                {upcomingSub.sub}
              </div>
              <div className="ev-bar">
                <i style={{ '--w': `${upcomingSub.width}%` } as CssVars} />
              </div>
            </div>
          </div>
        </div>
        <div className="card week">
          <div className="mo">
            {monthLabel}
            <b>{currentTime.getFullYear()}</b>
          </div>
          {week.map((d) => (
            <div key={d.label} className={`wd${d.today ? ' today' : ''}${d.has ? ' has' : ''}`}>
              <small>{d.label}</small>
              <b>{d.day}</b>
            </div>
          ))}
        </div>
        <div className="pair">
          <div className="card chip hov">
            <div className="eyebrow">CPU</div>
            <div className="big">
              {Math.round(stats.cpu_usage)}
              <small>%</small>
            </div>
            <svg
              className="spark"
              viewBox="0 0 120 30"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d={sparkPath(hist.cpu, 120, 30, 100, true)}
                fill="color-mix(in srgb,var(--accent) 22%,transparent)"
              />
              <path
                d={sparkPath(hist.cpu, 120, 30, 100)}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.4"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
          <div className="card chip hov">
            <div className="eyebrow">Memory</div>
            <div className="big">
              {stats.ram_used_gb.toFixed(1)}
              <small>GiB</small>
            </div>
            <svg
              className="spark"
              viewBox="0 0 120 30"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d={sparkPath(ram, 120, 30, ramMax, true, ramMin)}
                fill="color-mix(in srgb,var(--warm) 20%,transparent)"
              />
              <path
                d={sparkPath(ram, 120, 30, ramMax, false, ramMin)}
                fill="none"
                stroke="var(--warm)"
                strokeWidth="1.4"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
        </div>
        <div className="card vols">
          <div className="vrow">
            <Icon name="vol" size={16} />
            <Slider
              label="Master volume"
              value={clamp(data.volume / 100, 0, 1)}
              onChange={(v) => setMasterVolume(v * 100, 'ui')}
            />
            <output>{Math.round(data.volume)}%</output>
          </div>
          <div className="vrow">
            <button
              type="button"
              className={`vi${data.micMuted ? ' off' : ''}`}
              aria-label={data.micMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-pressed={data.micMuted}
              onClick={actions.toggleMicMute}
            >
              <Icon name="mic" size={16} />
            </button>
            <Slider
              label="Microphone level"
              value={clamp(data.micVolume / 100, 0, 1)}
              onChange={(v) => actions.setMicLevel(v * 100)}
            />
            <output>{data.micMuted ? 'Off' : `${Math.round(data.micVolume)}%`}</output>
          </div>
        </div>
      </div>
    </div>
  );
};
