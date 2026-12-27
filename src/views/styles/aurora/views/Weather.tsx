import type React from 'react';
import type { WeatherData } from '../../../../services/weather';
import { weatherIcon } from '../hooks';
import { Ic } from '../icons';
import { rise } from '../shared';

function uvLabel(uv: number): string {
  if (uv < 3) return 'Low';
  if (uv < 6) return 'Moderate';
  if (uv < 8) return 'High';
  if (uv < 11) return 'Very high';
  return 'Extreme';
}

const HourlyChart: React.FC<{ hourly: WeatherData['hourly'] }> = ({ hourly }) => {
  if (hourly.length < 2) return null;
  const temps = hourly.map((h) => h.temp);
  const mn = Math.min(...temps);
  const mx = Math.max(...temps);
  const span = mx - mn || 1;
  const pts = hourly.map((h, i): [number, number] => [
    8 + i * (264 / (hourly.length - 1)),
    52 - ((h.temp - mn) / span) * 34,
  ]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const cx = (pts[i - 1][0] + pts[i][0]) / 2;
    d += ` C${cx},${pts[i - 1][1]} ${cx},${pts[i][1]} ${pts[i][0]},${pts[i][1]}`;
  }
  return (
    <svg viewBox="0 0 280 92" aria-label="Hourly temperature">
      <defs>
        <linearGradient id="au-hg" x1="0" x2="1">
          <stop offset="0" style={{ stopColor: 'var(--au-accent-text)' }} />
          <stop offset="1" style={{ stopColor: 'var(--au-c4)' }} />
        </linearGradient>
      </defs>
      <path d={d} fill="none" stroke="url(#au-hg)" strokeWidth="2.4" strokeLinecap="round" />
      {pts.map(([x, y], i) => (
        <g key={hourly[i].time + i}>
          <circle
            cx={x}
            cy={y}
            r={i === 0 ? 4.5 : 2.2}
            style={{ fill: i === 0 ? 'var(--au-accent)' : 'var(--au-ink-3)' }}
          />
          {i % 2 === 0 && (
            <>
              <text className="tv" x={x} y={y - 12} textAnchor="middle">
                {hourly[i].temp}°
              </text>
              <text x={x} y={84} textAnchor="middle">
                {hourly[i].time.toUpperCase()}
              </text>
            </>
          )}
        </g>
      ))}
    </svg>
  );
};

export const Weather: React.FC<{
  weather: WeatherData;
  onRefresh: () => void;
  loading: boolean;
}> = ({ weather, onRefresh, loading }) => {
  const live = weather.isLive;
  const days = weather.daily.slice(1, 6);
  const glyph = weatherIcon(weather.code);
  return (
    <>
      <div className="au-wx-l au-rise" style={rise(0)}>
        <div className="au-eyebrow">
          <span>{weather.locationName}</span>
          <button
            type="button"
            className={`au-wx-refresh${loading ? ' spin' : ''}`}
            aria-label="Refresh weather"
            title="Refresh weather"
            disabled={loading}
            onClick={onRefresh}
          >
            <Ic n="restart" />
          </button>
        </div>
      </div>
      <div className="au-wx-big au-rise" style={rise(1)}>
        {live ? weather.temp : '--'}
        <sup>°</sup>
      </div>
      <div className="au-wx-c au-rise" style={rise(2)}>
        <h2 className="au-h-title">{live ? weather.condition : 'Weather unavailable'}</h2>
        <div className="au-muted au-small au-wx-feel">
          {live
            ? `Feels like ${weather.feelsLike}° · High ${weather.high}° · Low ${weather.low}°`
            : 'Check your connection or set a location in Settings'}
        </div>
      </div>
      <div className="au-wx-sun au-rise" style={rise(1)}>
        <Ic n={glyph} className={glyph === 'sun' ? 'spin' : undefined} />
      </div>
      {live && (
        <>
          <div className="au-wx-met au-rise" style={rise(3)}>
            {(
              [
                ['Wind', `${weather.windSpeed} ${weather.windUnit}`],
                ['Humidity', `${weather.humidity}%`],
                [
                  'UV',
                  weather.uvIndex === undefined
                    ? '—'
                    : `${weather.uvIndex} · ${uvLabel(weather.uvIndex)}`,
                ],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="au-card">
                <div className="au-eyebrow">{label}</div>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <div className="au-wx-hr au-rise" style={rise(2)}>
            <HourlyChart hourly={weather.hourly} />
          </div>
          <div className="au-wx-days au-rise" style={rise(4)}>
            {days.map((d) => (
              <div key={d.day} className="au-card au-wd5 hov">
                {d.day.toUpperCase()}
                <Ic n={weatherIcon(d.code)} />
                <b>
                  {d.tempMax}°<small>{d.tempMin}°</small>
                </b>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
};
