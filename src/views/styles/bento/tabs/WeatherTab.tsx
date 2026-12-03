import { weatherGlyph } from '../format';
import { Icon } from '../icons';
import { useLive } from '../live';
import type { CssVars } from '../types';
import { Chip, Hd } from '../ui';

const CURVE_W = 530;
const CURVE_H = 92;
const CURVE_TOP = 24;
const CURVE_X = 14;

function HourlyCurve({ temps, labels }: { temps: number[]; labels: string[] }) {
  const mn = Math.min(...temps) - 1;
  const mx = Math.max(...temps) + 1;
  const points = temps.map((t, i) => {
    const x = CURVE_X + (i / Math.max(1, temps.length - 1)) * (CURVE_W - CURVE_X * 2);
    const y = CURVE_TOP + CURVE_H - ((t - mn) / (mx - mn)) * CURVE_H;
    return [x, y] as const;
  });
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const cx = (a[0] + b[0]) / 2;
    d += ` C${cx},${a[1]} ${cx},${b[1]} ${b[0]},${b[1]}`;
  }
  const base = CURVE_TOP + CURVE_H;
  return (
    <svg
      className="cv"
      viewBox={`0 0 ${CURVE_W} ${base + 24}`}
      role="img"
      aria-label="Hourly temperatures"
    >
      <defs>
        <linearGradient id="bento-wx-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--wa)" stopOpacity=".35" />
          <stop offset="1" stopColor="var(--wa)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={`${d} L${CURVE_W - CURVE_X},${base} L${CURVE_X},${base} Z`}
        fill="url(#bento-wx-fill)"
      />
      <path d={d} fill="none" stroke="var(--wa)" strokeWidth="2.4" strokeLinecap="round" />
      {points.map(([x, y], i) => (
        <g key={labels[i] + i}>
          <circle cx={x} cy={y} r="3.2" fill="var(--wa)" />
          <text
            x={x}
            y={y - 9}
            textAnchor="middle"
            fill="var(--ink)"
            fontSize="10.5"
            fontWeight="600"
            fontFamily="Cascadia Mono,Consolas,monospace"
          >
            {temps[i]}°
          </text>
          <text
            x={x}
            y={base + 17}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="9.5"
            fontFamily="Cascadia Mono,Consolas,monospace"
          >
            {labels[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function WeatherTab() {
  const weather = useLive((p) => p.weather);
  const known = weather.code >= 0;
  const now: CssVars = { '--h': 42 };
  const crv: CssVars = { '--h': 42 };
  const days: CssVars = { '--h': 200, paddingTop: 10 };

  return (
    <div className="wxv">
      <div className="card now" style={now}>
        <Hd icon="pin" label={weather.locationName} sp={<Chip ac>{weather.condition}</Chip>} />
        <div className="wx-ic">
          <Icon name={weatherGlyph(weather.code)} />
        </div>
        <div className="wx-t">
          {known ? weather.temp : '--'}
          <sup>°</sup>
        </div>
        <div className="sub wx-range">
          {known
            ? `${weather.low}° / ${weather.high}° · feels ${weather.feelsLike}°`
            : 'Weather is unavailable right now'}
        </div>
        <div className="kv wx-kv">
          <div>
            <Icon name="wind" />
            <b>{known ? `${weather.windSpeed} mph` : '--'}</b>
          </div>
          <div>
            <Icon name="drop" />
            <b>{known ? `${weather.humidity}%` : '--'}</b>
          </div>
        </div>
      </div>
      <div className="card crv" style={crv}>
        <Hd icon="clock" label="Next hours" />
        {weather.hourly.length > 1 ? (
          <HourlyCurve
            temps={weather.hourly.map((h) => h.temp)}
            labels={weather.hourly.map((h) => h.time)}
          />
        ) : (
          <div className="ls-empty">No hourly forecast available.</div>
        )}
      </div>
      <div className="card crv" style={days}>
        <Hd icon="calendar" label="5-day forecast" />
        <div className="wx-days">
          {weather.daily.slice(0, 5).map((d) => (
            <div key={d.day}>
              {d.day.toUpperCase()}
              <Icon name={weatherGlyph(d.code)} />
              <b>{d.tempMax}°</b>
              <span className="dim-lo">{d.tempMin}°</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
