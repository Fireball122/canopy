import type { ReactNode } from 'react';
import { WIDGETS } from '../catalog';
import { degrees, formatRate, percent, percentLabel, rateFraction, shortDevice } from '../format';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { useTelemetry } from '../telemetry';
import type { CssVars } from '../types';
import { Chip, Hd, Ring, Spark } from '../ui';

interface Detail {
  label: string;
  value: string;
}

interface StatView {
  icon: IconName;
  label: string;
  unit: string;
  value: number | null;
  display: string;
  /** Header chip; empty hides it. */
  sub: string;
  ring: number;
  spark: 'cpu' | 'gpu' | 'ram' | 'gpuT';
  max: number;
  details: Detail[];
}

function useStatView(id: 'cpu' | 'gpu' | 'ram' | 'gputemp'): StatView {
  const stats = useLive((p) => p.stats);
  const telemetry = useTelemetry();

  if (id === 'cpu') {
    return {
      icon: 'cpu',
      label: 'CPU',
      unit: '%',
      value: stats.cpu_usage,
      display: percent(stats.cpu_usage),
      sub: degrees(stats.cpu_temp_c),
      ring: stats.cpu_usage,
      spark: 'cpu',
      max: 100,
      details: [
        { label: 'Temp', value: degrees(stats.cpu_temp_c) },
        { label: 'Cores', value: String(stats.core_usages?.length || '--') },
        { label: 'Peak', value: percentLabel(telemetry.peak('cpu')) },
        { label: 'Uptime', value: stats.uptime_formatted || '--' },
      ],
    };
  }
  if (id === 'gpu') {
    return {
      icon: 'monitor',
      label: 'GPU',
      unit: '%',
      value: stats.gpu_usage,
      display: percent(stats.gpu_usage),
      sub: degrees(stats.gpu_temp_c),
      ring: stats.gpu_usage ?? 0,
      spark: 'gpu',
      max: 100,
      details: [
        { label: 'Temp', value: degrees(stats.gpu_temp_c) },
        { label: 'Peak', value: percentLabel(telemetry.peak('gpu')) },
        { label: 'Avg', value: percentLabel(telemetry.average('gpu')) },
        { label: 'Device', value: shortDevice(stats.gpu_name) },
      ],
    };
  }
  if (id === 'ram') {
    const free = Math.max(0, stats.ram_total_gb - stats.ram_used_gb);
    return {
      icon: 'ram',
      label: 'RAM',
      unit: '%',
      value: stats.ram_usage,
      display: percent(stats.ram_usage),
      sub: `${stats.ram_used_gb.toFixed(1)} GB`,
      ring: stats.ram_usage,
      spark: 'ram',
      max: 100,
      details: [
        { label: 'Used', value: `${stats.ram_used_gb.toFixed(1)} GiB` },
        { label: 'Free', value: `${free.toFixed(1)} GiB` },
        { label: 'Total', value: `${stats.ram_total_gb.toFixed(0)} GiB` },
        { label: 'Peak', value: percentLabel(telemetry.peak('ram')) },
      ],
    };
  }
  // GPU temperature comes from NVML and is `null` without an NVIDIA driver; in that case nothing
  // but the empty headline is shown. Peak / average only cover samples actually read.
  const temp = stats.gpu_temp_c;
  const peak = telemetry.peak('gpuT');
  const average = telemetry.average('gpuT');
  const device = shortDevice(stats.gpu_name);
  return {
    icon: 'thermo',
    label: 'GPU Temp',
    unit: '°C',
    value: temp,
    display: temp === null ? '--' : String(Math.round(temp)),
    sub: temp === null ? 'No sensor' : device === '—' ? '' : device,
    ring: temp ?? 0,
    spark: 'gpuT',
    max: 100,
    details:
      temp === null
        ? []
        : [
            ...(peak === null ? [] : [{ label: 'Peak', value: degrees(peak) }]),
            ...(average === null ? [] : [{ label: 'Avg', value: degrees(average) }]),
            ...(stats.gpu_usage === null
              ? []
              : [{ label: 'Load', value: percentLabel(stats.gpu_usage) }]),
          ],
  };
}

/** CPU / GPU / RAM / GPU-temp card: ring (S), headline + sparkline (M/L) and detail tiles (L). */
export function StatWidget({ id }: { id: 'cpu' | 'gpu' | 'ram' | 'gputemp' }) {
  const view = useStatView(id);
  const hue = WIDGETS[id].hue as number;
  return (
    <>
      <Hd
        icon={view.icon}
        label={id === 'gputemp' ? 'GPU Temp' : view.label}
        sp={view.sub ? <Chip ac>{view.sub}</Chip> : undefined}
        spClass="v-ML"
      />
      <div className="st">
        <div className="st-ring v-S">
          <Ring value={view.ring} />
          <div>
            <b>{view.display}</b>
            <small>{view.unit}</small>
          </div>
        </div>
        <div className="st-main v-ML">
          <div className="big">
            <span>{view.display}</span>
            <small>{view.unit}</small>
          </div>
          <Spark kind={view.spark} hue={hue} max={view.max} />
        </div>
        <div className="st-det v-L">
          {view.details.map((d) => (
            <div key={d.label}>
              <span>{d.label}</span>
              <b>{d.value}</b>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Throughput({ kind, kbps }: { kind: 'down' | 'up'; kbps: number }): ReactNode {
  return (
    <span className={kind === 'up' ? 'nt-i u' : 'nt-i'}>
      <Icon name={kind} />
      <b>{formatRate(kbps)}</b>
    </span>
  );
}

export function NetWidget() {
  const stats = useLive((p) => p.stats);
  const telemetry = useTelemetry();
  const hue = WIDGETS.net.hue as number;
  const down: CssVars = { '--v': rateFraction(stats.net_down_kbps).toFixed(3) };
  const up: CssVars = { '--v': rateFraction(stats.net_up_kbps).toFixed(3) };
  const peakDown = telemetry.peak('down');
  const peakUp = telemetry.peak('up');
  return (
    <>
      <div className="wt">
        <Icon name="globe" />
        <span className="v-S">Net</span>
        <span className="v-ML">Network</span>
        <span className="sp v-L">
          {peakDown === null ? null : <Chip>peak ↓ {formatRate(peakDown)}</Chip>}
          {peakUp === null ? null : <Chip>peak ↑ {formatRate(peakUp)}</Chip>}
        </span>
      </div>
      <div className="nt-row v-S">
        <Throughput kind="down" kbps={stats.net_down_kbps} />
        <div className="bar">
          <i style={down} />
        </div>
        <Throughput kind="up" kbps={stats.net_up_kbps} />
        <div className="bar bar-short">
          <i style={up} />
        </div>
      </div>
      <div className="nt-big v-ML">
        <Throughput kind="down" kbps={stats.net_down_kbps} />
        <Throughput kind="up" kbps={stats.net_up_kbps} />
      </div>
      <Spark kind="net" hue={hue} className="v-ML" />
    </>
  );
}
