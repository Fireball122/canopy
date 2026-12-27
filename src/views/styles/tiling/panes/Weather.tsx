import type React from 'react';
import { useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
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
  const { weather, tempUnit, weatherLoading } = useData();
  const { settings, updateSettings } = useSettings();
  const a = useActions();
  const t = useTemp();
  const manual = settings.weatherLocationMode === 'manual';
  const [city, setCity] = useState(settings.manualCityName ?? '');
  const commitCity = () => {
    const next = city.trim();
    if (next === (settings.manualCityName ?? '')) return;
    updateSettings({ manualCityName: next });
    a.toast(next ? `weather location → ${next}` : 'weather location cleared', '⛅');
  };
  const updated = new Date(weather.updatedAt);
  const live = weather.isLive;
  const rows: [string, string][] = [
    ['humidity', live ? `${Math.round(weather.humidity)}%` : '—'],
    ['wind', live ? `${Math.round(weather.windSpeed)} ${weather.windUnit}` : '—'],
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
      <div className="row it">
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
      <div className="row it" style={{ marginTop: 4 }}>
        <span className="dim">location</span>
        <span className="f1" />
        <Segs
          name="location mode"
          value={manual ? 'manual' : 'auto'}
          options={[
            { value: 'auto', label: 'auto ip' },
            { value: 'manual', label: 'city' },
          ]}
          onChange={(v) => {
            updateSettings({ weatherLocationMode: v });
            a.toast(
              v === 'auto' ? 'weather location: automatic' : 'weather location: manual',
              '⛅',
            );
          }}
        />
      </div>
      {manual ? (
        <div className="srch it" style={{ marginTop: 4 }}>
          <span className="pr">❯</span>
          <input
            aria-label="Weather city"
            placeholder="city, e.g. Denver, CO"
            spellCheck={false}
            autoComplete="off"
            value={city}
            onChange={(e) => setCity(e.currentTarget.value)}
            onBlur={commitCity}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitCity();
                e.currentTarget.blur();
              }
            }}
          />
        </div>
      ) : null}
      <button
        type="button"
        tabIndex={-1}
        className="kb it wx-refresh"
        disabled={weatherLoading}
        onClick={a.refreshWeather}
      >
        {weatherLoading ? 'refreshing…' : '⟳ refresh'}
      </button>
    </>
  );
};
