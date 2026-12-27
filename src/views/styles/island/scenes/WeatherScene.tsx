import { useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { Seg } from '../Seg';
import { WeatherLocationSheet } from '../WeatherLocationSheet';
import { isSunny, weatherIcon } from '../wx';

const UNIT_OPTIONS = [
  { value: 'celsius', label: '°C' },
  { value: 'fahrenheit', label: '°F' },
] as const;

const uvLabel = (uv: number): string => {
  if (uv < 3) return 'Low';
  if (uv < 6) return 'Moderate';
  if (uv < 8) return 'High';
  return 'Very high';
};

/** Smooth area path through the hourly points inside a 100x100 viewBox. */
function curve(points: ReadonlyArray<readonly [number, number]>): string {
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const mid = (x0 + x1) / 2;
    d += `C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`;
  }
  return d;
}

export const WeatherScene = () => {
  const { data, actions } = useIsland();
  const { settings, updateSettings } = useSettings();
  const [locationOpen, setLocationOpen] = useState(false);
  const w = data.weather;
  const live = w.isLive;

  const chart = useMemo(() => {
    const hours = w.hourly.slice(0, 8);
    if (hours.length < 2) return null;
    const temps = hours.map((h) => h.temp);
    const mn = Math.min(...temps) - 2;
    const mx = Math.max(...temps) + 2;
    const pts = temps.map(
      (v, i) => [((i + 0.5) / hours.length) * 100, 100 - ((v - mn) / (mx - mn)) * 100] as const,
    );
    const line = curve(pts);
    return {
      hours,
      pts,
      line,
      area: `${line} L${pts[pts.length - 1][0]} 100 L${pts[0][0]} 100Z`,
    };
  }, [w.hourly]);

  const icon = weatherIcon(w.code);
  const sunny = isSunny(w.code);

  return (
    <div className="wx">
      <div className="card wx-now">
        <div className={`sunx${sunny ? '' : ' cloud'}${icon === 'sun' ? ' rays' : ''}`}>
          <Icon name={icon} size={84} />
        </div>
        <div>
          <div className="eyebrow">
            <Icon name="radio" size={11} />
            <span className="wx-loc">{w.locationName || 'Weather'}</span>
          </div>
        </div>
        <div>
          <div className="deg">
            {live ? Math.round(w.temp) : '—'}
            <sup>{w.unitSymbol}</sup>
          </div>
          <h3 style={{ marginTop: 8 }}>{live ? w.condition : 'No station data'}</h3>
          <p>
            {live
              ? `Feels like ${Math.round(w.feelsLike)}° · ${Math.round(w.low)}° / ${Math.round(w.high)}°`
              : 'Weather service unreachable'}
          </p>
        </div>
        <div className="wx-stats">
          <div>
            <small>Humidity</small>
            <b>{live ? `${w.humidity}%` : '—'}</b>
          </div>
          <div>
            <small>Wind</small>
            <b>{live ? `${w.windSpeed} ${w.windUnit}` : '—'}</b>
          </div>
          <div>
            <small>UV index</small>
            <b>{live && w.uvIndex !== undefined ? `${w.uvIndex} · ${uvLabel(w.uvIndex)}` : '—'}</b>
          </div>
        </div>
      </div>
      <div className="wx-r">
        <div className="card wx-hr">
          <div className="wx-tools">
            <button
              type="button"
              className="rbtn sm"
              aria-label="Refresh weather"
              title="Refresh weather"
              disabled={data.weatherLoading}
              onClick={actions.refreshWeather}
            >
              <Icon name="refresh" size={14} className={data.weatherLoading ? 'spin' : undefined} />
            </button>
            <button
              type="button"
              className="rbtn sm"
              aria-label="Change weather location"
              title="Change location"
              aria-haspopup="dialog"
              onClick={() => setLocationOpen(true)}
            >
              <Icon name="radio" size={14} />
            </button>
            <Seg
              label="Temperature unit"
              options={UNIT_OPTIONS}
              value={settings.temperatureUnit}
              onChange={(unit) => updateSettings({ temperatureUnit: unit })}
            />
          </div>
          <div className="eyebrow">Next {chart ? chart.hours.length : 8} hours</div>
          <div className="wx-chart">
            {chart ? (
              <>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="isl-wx-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="var(--accent)" stopOpacity=".35" />
                      <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={chart.area} fill="url(#isl-wx-grad)" />
                  <path
                    d={chart.line}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                  />
                </svg>
                {chart.pts.map((p) => (
                  <i key={p[0]} style={{ left: `${p[0]}%`, top: `${p[1]}%` }} />
                ))}
              </>
            ) : (
              <div className="wx-off">Hourly forecast unavailable</div>
            )}
          </div>
          <div
            className="wx-hrs"
            style={{ gridTemplateColumns: `repeat(${chart?.hours.length ?? 8},1fr)` }}
          >
            {(chart?.hours ?? []).map((h) => (
              <div key={h.time}>
                <b>{Math.round(h.temp)}°</b>
                {h.time}
              </div>
            ))}
          </div>
        </div>
        <div className="wx-days">
          {w.daily.slice(0, 5).map((d) => (
            <div className="card wxd" key={d.day}>
              <small>{d.day.toUpperCase()}</small>
              <Icon name={weatherIcon(d.code)} size={24} />
              <b>
                {Math.round(d.tempMax)}° <span>{Math.round(d.tempMin)}°</span>
              </b>
            </div>
          ))}
        </div>
      </div>
      {locationOpen && <WeatherLocationSheet onClose={() => setLocationOpen(false)} />}
    </div>
  );
};
