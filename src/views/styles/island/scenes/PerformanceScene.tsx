import { type ReactNode, useState } from 'react';
import { useIsland } from '../context';
import { Icon, type IconName } from '../icons';
import { type CssVars, clamp, sparkPath } from '../model';
import { PerfDetailsSheet } from '../PerfDetailsSheet';
import { Seg } from '../Seg';

type NetView = 'bars' | 'graph';
const NET_OPTIONS = [
  { value: 'bars', label: 'Bars' },
  { value: 'graph', label: 'Live' },
] as const;

const TICKS = Array.from({ length: 60 }, (_, i) => {
  const a = (i / 60) * Math.PI * 2;
  const r2 = i % 5 ? 86.5 : 89;
  return {
    x1: 90 + Math.cos(a) * 84,
    y1: 90 + Math.sin(a) * 84,
    x2: 90 + Math.cos(a) * r2,
    y2: 90 + Math.sin(a) * r2,
  };
});

const arc = (value: number, max: number): CssVars => ({
  strokeDasharray: `${clamp((value / max) * 100, 0.4, 100).toFixed(1)} 100`,
});

interface RingProps {
  icon: IconName;
  rc: string;
  rc2: string;
  value: ReactNode;
  label: string;
  outer: number;
  inner: number;
  caption: ReactNode;
}

const RingCard = ({ icon, rc, rc2, value, label, outer, inner, caption }: RingProps) => {
  const cardStyle: CssVars = { '--rc': rc };
  const ringStyle: CssVars = { '--rc2': rc2 };
  return (
    <div className="card rcard hov" style={cardStyle}>
      <div className="gauge" style={ringStyle}>
        <svg viewBox="0 0 180 180" aria-hidden="true">
          {TICKS.map((t, i) => (
            <line key={i} className="tick" x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
          ))}
          <circle className="trk" cx="90" cy="90" r="72" strokeWidth="10" />
          <circle className="trk" cx="90" cy="90" r="56" strokeWidth="8" />
          <circle
            className="arc a1"
            cx="90"
            cy="90"
            r="72"
            strokeWidth="10"
            pathLength="100"
            style={arc(outer, 100)}
            transform="rotate(-90 90 90)"
          />
          <circle
            className="arc a2"
            cx="90"
            cy="90"
            r="56"
            strokeWidth="8"
            pathLength="100"
            style={arc(inner, 100)}
            transform="rotate(-90 90 90)"
          />
        </svg>
        <div className="ring-c">
          <Icon name={icon} size={15} />
          <b>{value}</b>
          <span>{label}</span>
        </div>
      </div>
      <div className="rcap">{caption}</div>
    </div>
  );
};

const shortGpu = (name: string | null | undefined): string =>
  (name ?? 'GPU')
    .replace(/NVIDIA|GeForce|AMD|Radeon|Intel\(R\)|\(TM\)|Graphics|Series/gi, '')
    .replace(/\s+/g, ' ')
    .trim() || 'GPU';

const speed = (kbps: number): [string, string] =>
  kbps >= 1000 ? [(kbps / 1000).toFixed(2), 'MB/s'] : [String(Math.round(kbps)), 'KB/s'];

export const PerformanceScene = () => {
  const { data, hist } = useIsland();
  const { stats } = data;
  const [view, setView] = useState<NetView>('bars');
  const [detailsOpen, setDetailsOpen] = useState(false);

  const cpuTemp = stats.cpu_temp_c;
  const gpuTemp = stats.gpu_temp_c;
  const gpuLoad = stats.gpu_usage;
  const ramPct = stats.ram_total_gb > 0 ? (stats.ram_used_gb / stats.ram_total_gb) * 100 : 0;

  const downMax = Math.max(1500, ...hist.down);
  const upMax = Math.max(500, ...hist.up);
  const down = speed(stats.net_down_kbps);
  const up = speed(stats.net_up_kbps);
  const meter = (value: number, max: number): CssVars => ({
    '--w': `${clamp((value / max) * 100, 2, 100)}%`,
  });

  return (
    <div className="perf">
      <RingCard
        icon="cpu"
        rc="var(--accent)"
        rc2="var(--warm)"
        value={
          <>
            {Math.round(stats.cpu_usage)}
            <sup>%</sup>
          </>
        }
        label={cpuTemp === null ? 'CPU' : `CPU · ${Math.round(cpuTemp)}°C`}
        outer={stats.cpu_usage}
        inner={cpuTemp ?? 0}
        caption={
          <>
            <i />
            {Math.round(stats.cpu_usage)}% usage
            {cpuTemp !== null && (
              <>
                <i className="w" style={{ marginLeft: 4 }} />
                {Math.round(cpuTemp)}°C
              </>
            )}
          </>
        }
      />
      <RingCard
        icon="activity"
        rc="var(--cool)"
        rc2="var(--cool)"
        value={
          gpuLoad === null ? (
            '—'
          ) : (
            <>
              {Math.round(gpuLoad)}
              <sup>%</sup>
            </>
          )
        }
        label={
          gpuTemp === null
            ? shortGpu(stats.gpu_name)
            : `${shortGpu(stats.gpu_name)} · ${Math.round(gpuTemp)}°C`
        }
        outer={gpuLoad ?? 0}
        inner={gpuTemp ?? 0}
        caption={
          gpuLoad === null ? (
            'No GPU telemetry'
          ) : (
            <>
              <i />
              {Math.round(gpuLoad)}% load
              {gpuTemp !== null && (
                <>
                  <i className="w" style={{ marginLeft: 4 }} />
                  {Math.round(gpuTemp)}°C
                </>
              )}
            </>
          )
        }
      />
      <RingCard
        icon="window"
        rc="var(--warm)"
        rc2="var(--warm)"
        value={
          <>
            {stats.ram_used_gb.toFixed(1)}
            <sup>GiB</sup>
          </>
        }
        label={`of ${Math.round(stats.ram_total_gb)} GiB`}
        outer={ramPct}
        inner={stats.disk_usage}
        caption={
          <>
            <i />
            {Math.round(ramPct)}% RAM
            <i className="w" style={{ marginLeft: 4 }} />
            {Math.round(stats.disk_usage)}% disk
          </>
        }
      />
      <div className="card net" data-v={view}>
        <div className="net-h">
          <button
            type="button"
            className="tchip"
            aria-haspopup="dialog"
            onClick={() => setDetailsOpen(true)}
          >
            <Icon name="cpu" size={13} />
            Details
          </button>
          <Seg label="Network view" options={NET_OPTIONS} value={view} onChange={setView} />
        </div>
        <div className="nb">
          <div className="nb-top">
            <Icon name="down" size={14} />
            <em>Down</em>
            <b>
              {down[0]}
              <small>{down[1]}</small>
            </b>
          </div>
          <div className="meter">
            <i style={meter(stats.net_down_kbps, downMax)} />
          </div>
          <svg className="g" viewBox="0 0 160 36" preserveAspectRatio="none" aria-hidden="true">
            <path
              d={sparkPath(hist.down, 160, 36, downMax, true)}
              fill="color-mix(in srgb,var(--accent) 20%,transparent)"
            />
            <path
              d={sparkPath(hist.down, 160, 36, downMax)}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="1.6"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
        <div className="nb">
          <div className="nb-top">
            <Icon name="up" size={14} />
            <em>Up</em>
            <b>
              {up[0]}
              <small>{up[1]}</small>
            </b>
          </div>
          <div className="meter">
            <i style={meter(stats.net_up_kbps, upMax)} />
          </div>
          <svg className="g" viewBox="0 0 160 36" preserveAspectRatio="none" aria-hidden="true">
            <path
              d={sparkPath(hist.up, 160, 36, upMax, true)}
              fill="color-mix(in srgb,var(--warm) 20%,transparent)"
            />
            <path
              d={sparkPath(hist.up, 160, 36, upMax)}
              fill="none"
              stroke="var(--warm)"
              strokeWidth="1.6"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
        <div className="side">
          <div className="mini">
            DISK <b>{Math.round(stats.disk_usage)}%</b>
          </div>
          <div className="mini">
            UPTIME <b>{stats.uptime_formatted.replace(/^up\s+/i, '') || '—'}</b>
          </div>
        </div>
      </div>
      {detailsOpen && <PerfDetailsSheet onClose={() => setDetailsOpen(false)} />}
    </div>
  );
};
