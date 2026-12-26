import type React from 'react';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import { formatProcessCpu, type SystemStats } from '../../../../services/hostBridge';
import { clamp, css } from '../color';
import { Ic, type IconName } from '../icons';
import { useCanvasView, useFrame } from '../runtime';
import { Seg } from '../Slider';
import { formatRate, formatTemp, rise } from '../shared';

type SparkKey = 'cpu' | 'gpu' | 'ram' | 'down' | 'up' | 'disk';
const SPARK_POINTS = 48;

interface SparkSeries {
  d: number[];
  /** When the newest sample arrived; drives the smooth right-to-left scroll. */
  t0: number;
}

type SparkStore = Record<SparkKey, SparkSeries>;

const emptyStore = (): SparkStore => {
  const now = performance.now();
  const s = (): SparkSeries => ({ d: new Array<number>(SPARK_POINTS).fill(0), t0: now });
  return { cpu: s(), gpu: s(), ram: s(), down: s(), up: s(), disk: s() };
};

interface NetCard {
  k: SparkKey;
  label: string;
  icon: IconName;
  num: string;
  unit: string;
  sub: string;
  color: number;
  max: number | 'auto';
}

function sampleOf(stats: SystemStats): Record<SparkKey, number> {
  return {
    cpu: stats.cpu_usage,
    gpu: stats.gpu_usage ?? 0,
    ram: stats.ram_usage,
    down: stats.net_down_kbps,
    up: stats.net_up_kbps,
    disk: stats.disk_usage,
  };
}

const Spark: React.FC<{
  store: RefObject<SparkStore>;
  k: SparkKey;
  max: number | 'auto';
  color: number;
  interval: number;
}> = ({ store, k, max, color, interval }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useCanvasView(ref);
  useFrame((engine, now) => {
    const v = view.current;
    const series = store.current?.[k];
    if (!v || !series) return;
    const { ctx, w, h } = v;
    const d = series.d;
    const n = d.length;
    const step = w / (n - 2);
    const f = clamp((now - series.t0) / interval);
    ctx.clearRect(0, 0, w, h);
    const mx = max === 'auto' ? Math.max(1, ...d) * 1.15 : max;
    const col = engine.cur.vis[color];
    const pts = d.map((val, i): [number, number] => [(i - f) * step, h - 3 - (val / mx) * (h - 8)]);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n - 1; i++) {
      const mxp = (pts[i][0] + pts[i + 1][0]) / 2;
      const myp = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mxp, myp);
    }
    ctx.lineTo(pts[n - 1][0], pts[n - 1][1]);
    ctx.strokeStyle = css(col);
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineTo(w + step, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, css(col, 0.32));
    g.addColorStop(1, css(col, 0));
    ctx.fillStyle = g;
    ctx.fill();
  });
  return <canvas ref={ref} aria-hidden="true" tabIndex={-1} />;
};

const Rings: React.FC<{ id: string; outer: number; inner: number }> = ({ id, outer, inner }) => (
  <svg className="au-ring" viewBox="0 0 120 120" width="112" height="112" aria-hidden="true">
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" style={{ stopColor: 'var(--au-accent)' }} />
        <stop offset="1" style={{ stopColor: 'var(--au-c2)' }} />
      </linearGradient>
    </defs>
    <circle className="t" cx="60" cy="60" r="52" strokeWidth="7" />
    <circle
      className="v"
      cx="60"
      cy="60"
      r="52"
      strokeWidth="7"
      stroke={`url(#${id})`}
      pathLength="100"
      strokeDasharray="100"
      strokeDashoffset={100 - clamp(outer) * 100}
    />
    <circle className="t" cx="60" cy="60" r="40" strokeWidth="3" style={{ opacity: 0.6 }} />
    <circle
      className="v"
      cx="60"
      cy="60"
      r="40"
      strokeWidth="3"
      style={{ stroke: 'var(--au-c4)' }}
      pathLength="100"
      strokeDasharray="100"
      strokeDashoffset={100 - clamp(inner) * 100}
    />
  </svg>
);

const REFRESH_OPTIONS = [
  { value: '900', label: '1 s' },
  { value: '2500', label: '2.5 s' },
  { value: '5000', label: '5 s' },
] as const;

const VIEW_OPTIONS = [
  { value: 'live', label: 'Live' },
  { value: 'detail', label: 'Cores' },
] as const;
export const Performance: React.FC<{ stats: SystemStats }> = ({ stats }) => {
  const { settings } = useSettings();
  const fahrenheit = settings.temperatureUnit === 'fahrenheit';
  const open = usePanelOpen();
  const [refresh, setRefresh] = useState<string>('900');
  const [view, setView] = useState<'live' | 'detail'>('live');
  const interval = Number(refresh);

  const latest = useRef(stats);
  useLayoutEffect(() => {
    latest.current = stats;
  });
  const store = useRef<SparkStore>(emptyStore());
  const [peaks, setPeaks] = useState({ down: 0, up: 0 });

  useEffect(() => {
    if (!open) return undefined;
    const push = () => {
      const sample = sampleOf(latest.current);
      const now = performance.now();
      for (const key of Object.keys(sample) as SparkKey[]) {
        const s = store.current[key];
        s.d.shift();
        s.d.push(sample[key]);
        s.t0 = now;
      }
      setPeaks({
        down: Math.max(...store.current.down.d),
        up: Math.max(...store.current.up.d),
      });
    };
    push();
    const id = window.setInterval(push, interval);
    return () => window.clearInterval(id);
  }, [open, interval]);

  const cores = stats.core_usages
    .slice(0, 32)
    .map((v) => Math.min(100, Math.max(0, Math.round(v))));
  const procs = stats.top_processes.slice(0, 6);
  const temp = (c: number | null) => (c === null ? '—' : formatTemp(c, fahrenheit));
  const down = formatRate(stats.net_down_kbps);
  const up = formatRate(stats.net_up_kbps);
  const gauges: Array<{
    k: SparkKey;
    label: string;
    num: string;
    unit: string;
    outer: number;
    inner: number;
    stats: Array<[string, string]>;
    color: number;
    max: number;
  }> = [
    {
      k: 'cpu',
      label: 'CPU',
      num: String(Math.round(stats.cpu_usage)),
      unit: '%',
      outer: stats.cpu_usage / 100,
      inner: ((stats.cpu_temp_c ?? 30) - 30) / 70,
      stats: [
        ['Temperature', temp(stats.cpu_temp_c)],
        ['Cores', stats.core_usages.length > 0 ? String(stats.core_usages.length) : '—'],
      ],
      color: 0,
      max: 100,
    },
    {
      k: 'gpu',
      label: 'GPU',
      num: stats.gpu_usage === null ? '—' : String(Math.round(stats.gpu_usage)),
      unit: stats.gpu_usage === null ? '' : '%',
      outer: (stats.gpu_usage ?? 0) / 100,
      inner: ((stats.gpu_temp_c ?? 30) - 30) / 70,
      stats: [
        ['Temperature', temp(stats.gpu_temp_c)],
        ['Device', stats.gpu_name ?? '—'],
      ],
      color: 2,
      max: 100,
    },
    {
      k: 'ram',
      label: 'Memory',
      num: stats.ram_used_gb.toFixed(1),
      unit: 'GB',
      outer: stats.ram_usage / 100,
      inner: stats.disk_usage / 100,
      stats: [
        ['Disk', `${Math.round(stats.disk_usage)}%`],
        ['Total', `${Math.round(stats.ram_total_gb)} GiB`],
      ],
      color: 1,
      max: 100,
    },
  ];

  const nets: NetCard[] = [
    {
      k: 'down',
      label: 'Download',
      icon: 'down',
      num: down.value,
      unit: down.unit,
      sub: `peak ${Math.round(peaks.down)} KB/s`,
      color: 0,
      max: 'auto',
    },
    {
      k: 'up',
      label: 'Upload',
      icon: 'up',
      num: up.value,
      unit: up.unit,
      sub: `peak ${Math.round(peaks.up)} KB/s`,
      color: 1,
      max: 'auto',
    },
    {
      k: 'disk',
      label: 'Disk',
      icon: 'disk',
      num: String(Math.round(stats.disk_usage)),
      unit: '%',
      sub: `${stats.disk_used_gb.toFixed(0)} / ${stats.disk_total_gb.toFixed(0)} GB`,
      color: 2,
      max: 100,
    },
  ];

  return (
    <>
      <div className="au-p-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">
            <span className="au-live-dot" />
            Live telemetry
          </div>
          <h2 className="au-h-title">Performance</h2>
        </div>
        <div className="au-cn-tools">
          {view === 'live' && (
            <Seg
              value={refresh}
              label="Chart sampling interval"
              options={REFRESH_OPTIONS}
              onChange={setRefresh}
            />
          )}
          <Seg value={view} label="Performance view" options={VIEW_OPTIONS} onChange={setView} />
        </div>
      </div>

      {view === 'detail' ? (
        <div className="au-pd au-rise" style={rise(1)}>
          <article className="au-card au-pd-cores">
            <div className="au-eyebrow">
              <span>CPU cores</span>
              <em>{stats.cpu_name ?? `${cores.length} logical`}</em>
            </div>
            <div className="bars" role="img" aria-label="Per-core CPU usage">
              {cores.map((c, i) => (
                <div key={i} className="core" title={`Core ${i}: ${c}%`}>
                  <i style={{ height: `${Math.max(3, c)}%` }} />
                  <span>{i}</span>
                </div>
              ))}
              {cores.length === 0 && <div className="au-mx-empty">No per-core data</div>}
            </div>
          </article>
          <article className="au-card au-pd-procs">
            <div className="au-eyebrow">
              <span>Top processes</span>
              <em>CPU · memory</em>
            </div>
            <div className="list">
              {procs.map((p) => (
                <div key={p.pid} className="proc">
                  <span>{p.name}</span>
                  <b>{formatProcessCpu(p.cpu_usage)}</b>
                  <em>
                    {p.memory_mb >= 1024
                      ? `${(p.memory_mb / 1024).toFixed(1)} GB`
                      : `${Math.round(p.memory_mb)} MB`}
                  </em>
                </div>
              ))}
              {procs.length === 0 && <div className="au-mx-empty">No process data</div>}
            </div>
          </article>
        </div>
      ) : (
        <>
          <div className="au-gauges">
            {gauges.map((g) => (
              <article key={g.k} className="au-card au-g hov au-rise" style={rise(g.color + 1)}>
                <div className="rg">
                  <Rings id={`au-rg-${g.k}`} outer={g.outer} inner={g.inner} />
                  <div className="v2">
                    <div className="num">
                      {g.num}
                      <small>{g.unit}</small>
                    </div>
                    <div className="sub">{g.label.toUpperCase()}</div>
                  </div>
                </div>
                <div className="st">
                  {g.stats.map(([name, value]) => (
                    <div key={name}>
                      {name}
                      <b>{value}</b>
                    </div>
                  ))}
                </div>
                <Spark store={store} k={g.k} max={g.max} color={g.color} interval={interval} />
              </article>
            ))}
          </div>

          <div className="au-nets">
            {nets.map((n, i) => (
              <article key={n.k} className="au-card au-n hov au-rise" style={rise(i + 4)}>
                <div className="au-eyebrow">
                  <span>
                    <Ic n={n.icon} />
                    {n.label}
                  </span>
                  <em>{n.sub}</em>
                </div>
                <div className="num">
                  {n.num}
                  <small>{n.unit}</small>
                </div>
                <Spark store={store} k={n.k} max={n.max} color={n.color} interval={interval} />
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
};
