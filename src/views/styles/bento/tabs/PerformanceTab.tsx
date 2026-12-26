import { formatProcessCpu } from '../../../../services/hostBridge';
import { useBento } from '../context';
import { degrees, formatRate, percent, percentLabel, rateFraction, shortDevice } from '../format';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { glyphForApp } from '../sessions';
import { useTelemetry } from '../telemetry';
import type { CssVars } from '../types';
import { Chip, Hd, Ring, Seg, Spark } from '../ui';

function deviceLabel(prefix: string, name: string | null | undefined): string {
  const short = shortDevice(name);
  return short === '—' || short.toUpperCase() === prefix ? prefix : `${prefix} · ${short}`;
}
interface Metric {
  key: 'gpu' | 'cpu' | 'ram';
  icon: IconName;
  label: string;
  hue: number;
  value: number | null;
  sub: string;
  kv: Array<[string, string]>;
}

function MetricCard({ metric }: { metric: Metric }) {
  const style: CssVars = { '--h': metric.hue };
  return (
    <div className="card g" style={style}>
      <Hd icon={metric.icon} label={metric.label} sp={<Chip ac>{metric.sub}</Chip>} />
      <div className="row">
        <div className="st-ring">
          <Ring value={metric.value ?? 0} />
          <div>
            <b>{percent(metric.value)}</b>
            <small>%</small>
          </div>
        </div>
        <div className="kv">
          {metric.kv.map(([label, value]) => (
            <div key={label}>
              {label}
              <b>{value}</b>
            </div>
          ))}
        </div>
      </div>
      <Spark kind={metric.key} hue={metric.hue} className="g-spark" />
    </div>
  );
}

export function PerformanceTab() {
  const stats = useLive((p) => p.stats);
  const telemetry = useTelemetry();
  const { prefs, patchPrefs } = useBento();

  const free = Math.max(0, stats.ram_total_gb - stats.ram_used_gb);
  const metrics: Metric[] = [
    {
      key: 'gpu',
      icon: 'monitor',
      label: deviceLabel('GPU', stats.gpu_name),
      hue: 200,
      value: stats.gpu_usage,
      sub: degrees(stats.gpu_temp_c),
      kv: [
        ['Temp', degrees(stats.gpu_temp_c)],
        ['Peak', percentLabel(telemetry.peak('gpu'))],
        ['Avg', percentLabel(telemetry.average('gpu'))],
      ],
    },
    {
      key: 'cpu',
      icon: 'cpu',
      label: deviceLabel('CPU', stats.cpu_name),
      hue: 14,
      value: stats.cpu_usage,
      sub: degrees(stats.cpu_temp_c),
      kv: [
        ['Temp', degrees(stats.cpu_temp_c)],
        ['Cores', String(stats.core_usages?.length || '--')],
        ['Peak', percentLabel(telemetry.peak('cpu'))],
      ],
    },
    {
      key: 'ram',
      icon: 'ram',
      label: `Memory · ${stats.ram_total_gb.toFixed(0)} GiB`,
      hue: 44,
      value: stats.ram_usage,
      sub: `${stats.ram_used_gb.toFixed(1)} GB`,
      kv: [
        ['Used', `${stats.ram_used_gb.toFixed(1)} GiB`],
        ['Free', `${free.toFixed(1)} GiB`],
        ['Peak', percentLabel(telemetry.peak('ram'))],
      ],
    },
  ];

  const down: CssVars = { '--v': rateFraction(stats.net_down_kbps).toFixed(3) };
  const up: CssVars = { '--v': rateFraction(stats.net_up_kbps).toFixed(3) };
  const disk: CssVars = { '--v': Math.max(0, Math.min(1, stats.disk_usage / 100)).toFixed(3) };
  const processes = (stats.top_processes ?? []).slice(0, 5);
  const cores = (stats.core_usages ?? []).slice(0, 32);
  const net: CssVars = { '--h': 172 };
  const pr: CssVars = { '--h': 70 };

  return (
    <div className="pf">
      {metrics.map((m) => (
        <MetricCard key={m.key} metric={m} />
      ))}
      <div className={`card net ${prefs.perfMode === 'bars' ? '' : prefs.perfMode}`} style={net}>
        <Hd
          icon={prefs.perfMode === 'cores' ? 'cpu' : 'globe'}
          label={prefs.perfMode === 'cores' ? `CPU cores · ${cores.length || '--'}` : 'Network'}
          sp={
            <Seg
              variant="sm"
              label="Lower card view"
              value={prefs.perfMode}
              onChange={(perfMode) => patchPrefs({ perfMode })}
              options={[
                { value: 'bars', label: 'Bars' },
                { value: 'live', label: 'Live graph' },
                { value: 'cores', label: 'Cores' },
              ]}
            />
          }
        />
        <div className="net-b">
          <div className="r">
            <span>
              <Icon name="down" />
              Down
            </span>
            <div className="bar">
              <i style={down} />
            </div>
            <b>{formatRate(stats.net_down_kbps)}</b>
          </div>
          <div className="r">
            <span>
              <Icon name="up" />
              Up
            </span>
            <div className="bar">
              <i style={up} />
            </div>
            <b>{formatRate(stats.net_up_kbps)}</b>
          </div>
          <div className="r">
            <span>
              <Icon name="hdd" />
              Disk
            </span>
            <div className="bar">
              <i style={disk} />
            </div>
            <b>
              {Math.round(stats.disk_used_gb)}/{Math.round(stats.disk_total_gb)} GB
            </b>
          </div>
        </div>
        <div className="net-l">
          <Spark kind="net" hue={172} />
        </div>
        <div className="net-c">
          {cores.length === 0 ? (
            <div className="ls-empty">No per-core data from the host.</div>
          ) : null}
          {cores.map((usage, index) => {
            const core: CssVars = { '--v': Math.max(0, Math.min(1, usage / 100)).toFixed(3) };
            return (
              <div key={index} className="co" title={`Core ${index}: ${Math.round(usage)}%`}>
                <b>{Math.round(usage)}</b>
                <span>
                  <i style={core} />
                </span>
                <small>{index}</small>
              </div>
            );
          })}
        </div>
      </div>
      <div className="card pr" style={pr}>
        <Hd icon="activity" label="Top processes" />
        {processes.length === 0 ? <div className="ls-empty">No process data yet.</div> : null}
        {processes.map((p) => {
          const bar: CssVars = { '--v': Math.min(1, (p.cpu_usage ?? 0) / 25).toFixed(3) };
          return (
            <div key={`${p.pid}-${p.name}`} className="pr-r">
              <span>
                <Icon name={glyphForApp(p.name) === 'volume' ? 'cpu' : glyphForApp(p.name)} />
                <span className="pr-n">{p.name}</span>
              </span>
              <b>{formatProcessCpu(p.cpu_usage)}</b>
              <div className="bar">
                <i style={bar} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
