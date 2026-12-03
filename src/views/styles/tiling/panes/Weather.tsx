import type React from 'react';
import { useMemo } from 'react';
import { drawHourly, type HourlyPoint } from '../charts';
import { useActions, useData } from '../context';
import { LiveCanvas, Segs } from '../ui';
import { artFor, convertTemp, WX_ART } from '../wx';
import { useTemp } from './shared';

export const WxNowPane: React.FC = () => {
  const { weather } = useData();
  const t = useTemp();
  if (!weather.isLive) {
    return (
      <div className="wxnow">
        <span className="lbl">{weather.locationName}</span>
        <span className="big">—</span>
        <span className="sub">weather unavailable</span>
      </div>
    );
  }
  return (
    <div className="wxnow">
      <span className="lbl">{weather.locationName}</span>
      <pre className="pre">{WX_ART[artFor(weather.code)].join('\n')}</pre>
      <span className="big">{t(weather.temp)}</span>
      <span className="sub">
        {weather.condition} · feels {t(weather.feelsLike, true)}
      </span>
      <span className="chip">
        ↑{t(weather.high, true)} ↓{t(weather.low, true)}
      </span>
    </div>
  );
};

export const WxForecastPane: React.FC = () => {
  const { weather } = useData();
  const t = useTemp();
  const days = weather.daily.slice(0, 6);
  if (days.length === 0) return <div className="empty">forecast unavailable</div>;
  return (
    <div className="fc" style={{ gridTemplateColumns: `repeat(${days.length},1fr)` }}>
      {days.map((d, i) => (
        <div key={`${d.day}-${i}`} className={`fcd it${i === 0 ? ' t' : ''}`}>
          <span className="lbl">{d.day}</span>
          <pre className="pre">{WX_ART[artFor(d.code)].join('\n')}</pre>
          <span className="hl">
            <b>{t(d.tempMax, true)}</b> <span className="dim">{t(d.tempMin, true)}</span>
          </span>
        </div>
      ))}
    </div>
  );
};

export const WxHourlyPane: React.FC = () => {
  const { weather, tempUnit } = useData();
  const points = useMemo<HourlyPoint[]>(
    () =>
      weather.hourly.slice(0, 16).map((h) => {
        const v = convertTemp(h.temp, weather.unit, tempUnit);
        return { label: h.time, value: v, valueText: `${Math.round(v)}°` };
      }),
    [weather.hourly, weather.unit, tempUnit],
  );
  if (points.length === 0) return <div className="empty">hourly data unavailable</div>;
  return (
    <div className="cvw">
      <LiveCanvas draw={drawHourly} label="Hourly temperature" hourly={points} />
    </div>
  );
};

export const WxDetailsPane: React.FC = () => {
  const { weather, tempUnit } = useData();
  const a = useActions();
  const t = useTemp();
  const updated = new Date(weather.updatedAt);
  const live = weather.isLive;
  const rows: [string, string][] = [
    ['humidity', live ? `${Math.round(weather.humidity)}%` : '—'],
    ['wind', live ? `${Math.round(weather.windSpeed)} mph` : '—'],
    ['feels like', t(weather.feelsLike)],
    ['high / low', `${t(weather.high, true)} / ${t(weather.low, true)}`],
    ...(live && weather.uvIndex != null
      ? ([['uv index', String(Math.round(weather.uvIndex))]] as [string, string][])
      : []),
    [
      'updated',
      live
        ? updated.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })
        : 'offline',
    ],
  ];
  return (
    <>
      {rows.map(([k, v]) => (
        <div key={k} className="kv it">
          <span>{k}</span>
          <span>{v}</span>
        </div>
      ))}
      <div className="hr" />
      <div className="row">
        <span className="dim">units</span>
        <span className="f1" />
        <Segs
          name="unit"
          value={tempUnit}
          options={[
            { value: 'celsius', label: 'C' },
            { value: 'fahrenheit', label: 'F' },
          ]}
          onChange={a.setTempUnit}
        />
      </div>
    </>
  );
};
