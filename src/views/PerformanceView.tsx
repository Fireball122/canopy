import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Cpu,
  HardDrive,
  Layers,
  MemoryStick,
  Trash2,
  Wifi,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import {
  formatProcessCpu,
  killProcess,
  type ProcessEntry,
  type SystemStats,
} from '../services/hostBridge';

export interface PerformanceViewProps {
  stats: SystemStats;
  initialDetailsOpen?: boolean;
}

interface ConcentricGaugeProps {
  outerPercent: number;
  innerPercent: number;
  outerColor: string;
  innerColor: string;
  centerValue: string;
  centerSublabel: string;
  pillText: string;
  icon: React.ReactNode;
}

function formatShortGpuName(raw: string | undefined): string {
  if (!raw) return 'GPU Core';
  const clean = raw
    .replace(/^NVIDIA\s+/i, '')
    .replace(/^AMD\s+/i, '')
    .replace(/^Intel(\(R\))?\s+/i, '')
    .replace(/GeForce\s+/i, '')
    .replace(/Graphics\s*$/i, '')
    .replace(/Laptop GPU\s*$/i, '')
    .trim();
  return clean || 'GPU Core';
}

function formatShortCpuName(raw: string | undefined): string {
  if (!raw) return 'CPU Core';
  const clean = raw
    .replace(/^AMD\s+/i, '')
    .replace(/^Intel(\(R\))?\s+/i, '')
    .replace(/Processor\s*$/i, '')
    .replace(/Core\(TM\)\s*/i, '')
    .replace(/\d+-Core\s*/i, '')
    .trim();
  return clean || 'CPU Core';
}
const ConcentricDualArcGauge: React.FC<ConcentricGaugeProps> = ({
  outerPercent,
  innerPercent,
  outerColor,
  innerColor,
  centerValue,
  centerSublabel,
  pillText,
  icon,
}) => {
  const size = 148;
  const center = size / 2;
  const outerRadius = 61;
  const innerRadius = 47;
  const outerStroke = 8;
  const innerStroke = 7;

  const outerCircumference = 2 * Math.PI * outerRadius;
  const innerCircumference = 2 * Math.PI * innerRadius;

  const clampedOuter = Math.min(100, Math.max(0, Number.isFinite(outerPercent) ? outerPercent : 0));
  const clampedInner = Math.min(100, Math.max(0, Number.isFinite(innerPercent) ? innerPercent : 0));

  const outerOffset = outerCircumference - (clampedOuter / 100) * outerCircumference;
  const innerOffset = innerCircumference - (clampedInner / 100) * innerCircumference;

  return (
    <div
      className="flex-1 bento-card p-3 flex flex-col items-center justify-between relative overflow-hidden"
      style={{
        background: 'var(--theme-card, rgba(255, 255, 255, 0.04))',
        borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
      }}
    >
      {/* Concentric Dual-Arc SVG */}
      <div
        className="relative flex items-center justify-center my-auto"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="transform -rotate-90 overflow-visible"
          aria-hidden="true"
        >
          {/* Outer Track */}
          <circle
            cx={center}
            cy={center}
            r={outerRadius}
            fill="transparent"
            stroke="var(--theme-track, rgba(255, 255, 255, 0.08))"
            strokeWidth={outerStroke}
          />
          {/* Outer Active Arc */}
          <circle
            cx={center}
            cy={center}
            r={outerRadius}
            fill="transparent"
            stroke={outerColor}
            strokeWidth={outerStroke}
            strokeDasharray={outerCircumference}
            strokeDashoffset={outerOffset}
            strokeLinecap="round"
            className="transition-[stroke-dashoffset] duration-500 ease-out"
            style={{
              filter: `drop-shadow(0 0 8px ${outerColor}55)`,
            }}
          />

          {/* Inner Track */}
          <circle
            cx={center}
            cy={center}
            r={innerRadius}
            fill="transparent"
            stroke="var(--theme-track, rgba(255, 255, 255, 0.08))"
            strokeWidth={innerStroke}
          />
          {/* Inner Active Arc */}
          <circle
            cx={center}
            cy={center}
            r={innerRadius}
            fill="transparent"
            stroke={innerColor}
            strokeWidth={innerStroke}
            strokeDasharray={innerCircumference}
            strokeDashoffset={innerOffset}
            strokeLinecap="round"
            className="transition-[stroke-dashoffset] duration-500 ease-out"
            style={{
              filter: `drop-shadow(0 0 6px ${innerColor}44)`,
            }}
          />
        </svg>

        {/* Center Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
          <div className="mb-1 opacity-80">{icon}</div>
          <div
            className="text-xl font-bold tracking-tight tabular-nums leading-none"
            style={{ color: 'var(--theme-text-primary)' }}
          >
            {centerValue}
          </div>
          <div
            className="text-[11px] font-medium mt-1 max-w-[110px] truncate"
            style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
            title={typeof centerSublabel === 'string' ? centerSublabel : undefined}
          >
            {centerSublabel}
          </div>
        </div>
      </div>

      {/* Bottom Pill Badge */}
      <div
        className="mt-1.5 px-3 py-0.5 rounded-full border text-[11px] font-mono font-semibold tabular-nums tracking-tight"
        style={{
          background: 'var(--theme-track, rgba(255, 255, 255, 0.06))',
          borderColor: 'var(--theme-border)',
          color: 'var(--theme-text-primary)',
        }}
      >
        {pillText}
      </div>
    </div>
  );
};

const SparklineMini: React.FC<{
  data: number[];
  color: string;
  width?: number;
  height?: number;
}> = ({ data, color, width = 94, height = 22 }) => {
  const pad = 2;
  const usableHeight = Math.max(1, height - pad * 2);
  const points = data
    .map((val, i) => {
      const clampedPercent = Math.max(0, Math.min(100, val));
      const x = (i / Math.max(1, data.length - 1)) * width;
      const y = pad + usableHeight * (1 - clampedPercent / 100);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPoints = `0,${height} ${points} ${width},${height}`;
  const safeId = color.replace(/[^a-zA-Z0-9]/g, '');

  return (
    <svg width={width} height={height} className="overflow-visible">
      <defs>
        <linearGradient id={`grad-${safeId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#grad-${safeId})`} />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const PerformanceView: React.FC<PerformanceViewProps> = ({ stats, initialDetailsOpen }) => {
  const { settings } = useSettings();
  const [detailsOpen, setDetailsOpen] = useState<boolean>(Boolean(initialDetailsOpen));
  const detailsRef = useRef<HTMLDivElement | null>(null);
  // The drawer opens below the visible area: bring it up so the click visibly does something.
  useEffect(() => {
    if (!detailsOpen) return;
    detailsRef.current?.scrollIntoView({
      behavior: settings.animationsEnabled ? 'smooth' : 'auto',
      block: 'start',
    });
  }, [detailsOpen, settings.animationsEnabled]);

  useEffect(() => {
    if (initialDetailsOpen) {
      setDetailsOpen(true);
    }
  }, [initialDetailsOpen]);
  const [gpuHistory, setGpuHistory] = useState<number[]>(() => new Array(30).fill(0));
  const [cpuHistory, setCpuHistory] = useState<number[]>(() => new Array(30).fill(0));
  const [ramHistory, setRamHistory] = useState<number[]>(() => new Array(30).fill(0));
  const [netDownHistory, setNetDownHistory] = useState<number[]>(() => new Array(30).fill(0));
  const [netUpHistory, setNetUpHistory] = useState<number[]>(() => new Array(30).fill(0));
  const [networkViewMode, setNetworkViewMode] = useState<'bars' | 'graph'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem('canopy_network_view_mode');
        if (stored === 'graph' || stored === 'bars') return stored;
      } catch (err) {
        console.warn('Could not read network view mode from localStorage:', err);
      }
    }
    return 'bars';
  });

  const gpuAvailable = stats.gpu_usage != null || stats.gpu_temp_c != null;
  const gpuTempC = stats.gpu_temp_c != null ? Math.round(stats.gpu_temp_c) : null;
  const gpuUsage = stats.gpu_usage != null ? Math.round(stats.gpu_usage) : 0;
  const cpuTempC = stats.cpu_temp_c != null ? Math.round(stats.cpu_temp_c) : null;
  const cpuUsage = Math.round(stats.cpu_usage || 0);
  const ramUsage = Math.round(stats.ram_usage || 0);
  const diskUsage = Math.round(stats.disk_usage || 0);

  const ramUsedGb = Number.isFinite(stats.ram_used_gb) ? stats.ram_used_gb : 0;
  const ramTotalGb = Number.isFinite(stats.ram_total_gb) ? stats.ram_total_gb : 0;
  const diskTotalGb = stats.disk_total_gb || 0;
  const diskUsedGb = stats.disk_used_gb || Math.round((diskUsage / 100) * diskTotalGb);
  const storageFreeGb = Math.max(0, Math.round(diskTotalGb - diskUsedGb));

  // Never invent throughput: an invalid sample reads as idle rather than a fake rate.
  const netDownKbps =
    Number.isFinite(stats.net_down_kbps) && stats.net_down_kbps >= 0 ? stats.net_down_kbps : 0;
  const netUpKbps =
    Number.isFinite(stats.net_up_kbps) && stats.net_up_kbps >= 0 ? stats.net_up_kbps : 0;

  useEffect(() => {
    setGpuHistory((prev) => [...prev.slice(1), gpuUsage]);
    setCpuHistory((prev) => [...prev.slice(1), cpuUsage]);
    setRamHistory((prev) => [...prev.slice(1), ramUsage]);
    setNetDownHistory((prev) => [
      ...prev.slice(1),
      Math.min(100, Math.round((netDownKbps / 1024) * 10)),
    ]);
    setNetUpHistory((prev) => [
      ...prev.slice(1),
      Math.min(100, Math.round((netUpKbps / 1024) * 10)),
    ]);
  }, [gpuUsage, cpuUsage, ramUsage, netDownKbps, netUpKbps]);

  const toggleNetworkViewMode = (mode: 'bars' | 'graph') => {
    setNetworkViewMode(mode);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('canopy_network_view_mode', mode);
      }
    } catch (err) {
      console.warn('Could not save network view mode to localStorage:', err);
    }
  };

  const downFormatted =
    netDownKbps >= 1024
      ? `${(netDownKbps / 1024).toFixed(1)} MB/s`
      : `${netDownKbps.toFixed(1)} KB/s`;
  const upFormatted =
    netUpKbps >= 1024 ? `${(netUpKbps / 1024).toFixed(1)} MB/s` : `${netUpKbps.toFixed(1)} KB/s`;
  const downBarPercent = Math.min(
    100,
    Math.max(6, Math.round((Math.log10(netDownKbps + 1) / 5) * 100)),
  );
  const upBarPercent = Math.min(
    100,
    Math.max(6, Math.round((Math.log10(netUpKbps + 1) / 5) * 100)),
  );
  // Per-core bars and the process table show host data only; fabricated rows would read as real.
  const coreUsages: number[] = useMemo(
    () =>
      Array.isArray(stats.core_usages)
        ? stats.core_usages.slice(0, 32).map((v) => Math.min(100, Math.max(0, Math.round(v))))
        : [],
    [stats.core_usages],
  );

  const topProcesses: ProcessEntry[] = useMemo(
    () => (Array.isArray(stats.top_processes) ? stats.top_processes.slice(0, 5) : []),
    [stats.top_processes],
  );

  // Local kill-process confirmation state (one row armed at a time)
  const [confirmKillPid, setConfirmKillPid] = useState<number | null>(null);
  const [killStatus, setKillStatus] = useState<{ text: string; error: boolean } | null>(null);

  const handleConfirmKill = async (proc: ProcessEntry) => {
    setConfirmKillPid(null);
    setKillStatus(null);
    try {
      const res = await killProcess(proc.pid);
      if (res.ok) {
        setKillStatus({ text: `Ended ${proc.name} (${proc.pid})`, error: false });
      } else {
        setKillStatus({ text: res.error || `Could not end ${proc.name}`, error: true });
      }
    } catch (error: unknown) {
      setKillStatus({
        text: error instanceof Error ? error.message : `Could not end ${proc.name}`,
        error: true,
      });
    }
    window.setTimeout(() => setKillStatus(null), 3500);
  };

  return (
    <div className="w-full h-full flex flex-col gap-2 overflow-y-auto pr-0.5 pointer-events-auto select-none">
      {/* Top Row: Three Large Concentric Dual-Arc Gauges Side by Side */}
      <div className="grid grid-cols-3 gap-2.5 shrink-0">
        <ConcentricDualArcGauge
          outerPercent={gpuUsage}
          innerPercent={gpuTempC !== null ? Math.min(100, (gpuTempC / 100) * 100) : 0}
          outerColor="var(--theme-accent)"
          innerColor="var(--theme-accent-warm, var(--theme-accent))"
          centerValue={gpuTempC !== null ? `${gpuTempC}°C` : gpuAvailable ? `${gpuUsage}%` : 'N/A'}
          centerSublabel={
            stats.gpu_name ? formatShortGpuName(stats.gpu_name) : gpuAvailable ? 'GPU Core' : 'GPU'
          }
          pillText={
            gpuAvailable
              ? `${gpuUsage}% Usage${gpuTempC !== null ? ` • ${gpuTempC}°C` : ''}`
              : 'No GPU data'
          }
          icon={<Activity className="w-4 h-4" style={{ color: 'var(--theme-accent)' }} />}
        />

        {/* Gauge 2: CPU (Outer = CPU Usage %, Inner = CPU Temp %) */}
        <ConcentricDualArcGauge
          outerPercent={cpuUsage}
          innerPercent={cpuTempC !== null ? Math.min(100, (cpuTempC / 100) * 100) : 0}
          outerColor="var(--theme-accent)"
          innerColor="var(--theme-accent-warm, var(--theme-accent))"
          centerValue={cpuTempC !== null ? `${cpuTempC}°C` : `${cpuUsage}%`}
          centerSublabel={
            stats.cpu_name
              ? formatShortCpuName(stats.cpu_name)
              : cpuTempC !== null
                ? 'CPU temp'
                : 'CPU load'
          }
          pillText={`${cpuUsage}% Usage${cpuTempC !== null ? ` • ${cpuTempC}°C` : ''}`}
          icon={<Cpu className="w-4 h-4" style={{ color: 'var(--theme-accent)' }} />}
        />

        {/* Gauge 3: Memory & Storage (Inner = RAM Usage %, Outer = Primary Disk Usage %) */}
        <ConcentricDualArcGauge
          outerPercent={diskUsage}
          innerPercent={ramUsage}
          outerColor="var(--theme-accent)"
          innerColor="var(--theme-accent-warm, var(--theme-accent))"
          centerValue={`${ramUsedGb.toFixed(1)}GiB`}
          centerSublabel={`of ${ramTotalGb.toFixed(0)}GiB RAM`}
          pillText={`${ramUsage}% RAM • ${diskUsage}% Disk`}
          icon={<MemoryStick className="w-4 h-4" style={{ color: 'var(--theme-accent)' }} />}
        />
      </div>

      {/* 30-Sample Rolling History Mini-Sparklines Bar (Aligned 1-to-1 with Gauges: GPU, CPU, RAM) */}
      <div className="grid grid-cols-3 gap-2.5 shrink-0">
        <div
          className="bento-card px-3 py-1.5 flex items-center justify-between gap-2 rounded-xl"
          style={{
            background: 'var(--theme-card, rgba(255, 255, 255, 0.035))',
            borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
          }}
        >
          <span className="text-[11px] font-mono font-medium text-[var(--theme-text-secondary)]">
            GPU Activity
          </span>
          <SparklineMini data={gpuHistory} color="var(--theme-snow)" width={96} height={22} />
        </div>

        <div
          className="bento-card px-3 py-1.5 flex items-center justify-between gap-2 rounded-xl"
          style={{
            background: 'var(--theme-card, rgba(255, 255, 255, 0.035))',
            borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
          }}
        >
          <span className="text-[11px] font-mono font-medium text-[var(--theme-text-secondary)]">
            CPU Activity
          </span>
          <SparklineMini data={cpuHistory} color="var(--theme-accent)" height={22} />
        </div>

        <div
          className="bento-card px-3 py-1.5 flex items-center justify-between gap-2 rounded-xl"
          style={{
            background: 'var(--theme-card, rgba(255, 255, 255, 0.035))',
            borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
          }}
        >
          <span className="text-[11px] font-mono font-medium text-[var(--theme-text-secondary)]">
            Memory Load
          </span>
          <SparklineMini data={ramHistory} color="var(--theme-ok)" width={96} height={22} />
        </div>
      </div>

      {/* Network Live Throughput & Activity Panel (Expanded to cleanly fill out vertical space) */}
      <div
        className="bento-card px-3 py-2 flex flex-col justify-between gap-2 shrink-0"
        style={{
          background: 'var(--theme-card, rgba(255, 255, 255, 0.04))',
          borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
        }}
      >
        {/* Network Header with Wifi Symbol & View Mode Toggle (Bars vs Live Graph) */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5 text-[var(--theme-snow)]" strokeWidth={2.2} />
            <span
              className="text-[11px] font-mono uppercase tracking-wider font-semibold"
              style={{ color: 'var(--theme-accent)' }}
            >
              Network
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 bg-[var(--theme-track)] p-0.5 rounded-full border border-[var(--theme-border)]">
              <button
                type="button"
                onClick={() => toggleNetworkViewMode('bars')}
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono transition-[color,background-color,border-color,opacity,transform,box-shadow] pointer-events-auto cursor-pointer ${
                  networkViewMode === 'bars'
                    ? 'bg-[var(--theme-card)] font-semibold shadow-sm text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                Bars
              </button>
              <button
                type="button"
                onClick={() => toggleNetworkViewMode('graph')}
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono transition-[color,background-color,border-color,opacity,transform,box-shadow] pointer-events-auto cursor-pointer ${
                  networkViewMode === 'graph'
                    ? 'bg-[var(--theme-card)] font-semibold shadow-sm text-white'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                Live Graph
              </button>
            </div>
            <button
              type="button"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((prev) => !prev)}
              className="px-2.5 py-1 rounded-full border text-[11px] font-mono font-medium flex items-center gap-1 transition-[color,background-color,border-color] pointer-events-auto cursor-pointer hover:border-[var(--theme-accent)]"
              style={{
                background: 'var(--theme-track)',
                borderColor: detailsOpen ? 'var(--theme-accent)' : 'var(--theme-border)',
                color: 'var(--theme-text-primary)',
              }}
            >
              <span>{detailsOpen ? 'Hide' : 'Show'} Cores &amp; Processes</span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${detailsOpen ? 'rotate-180' : ''}`}
                style={{ color: 'var(--theme-accent)' }}
              />
            </button>
          </div>
        </div>

        {networkViewMode === 'bars' ? (
          <div className="flex items-center gap-3 w-full justify-center">
            <div
              className="flex-1 px-3 py-2 rounded-xl border flex flex-col gap-1.5 min-w-[132px]"
              style={{
                background: 'var(--theme-track, rgba(255, 255, 255, 0.04))',
                borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.07))',
              }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                <span
                  className="flex items-center gap-1 font-medium"
                  style={{ color: 'var(--theme-text-secondary)' }}
                >
                  <ArrowDown className="w-3 h-3 text-[var(--theme-accent)]" strokeWidth={2.2} />
                  <span>Down</span>
                </span>
                <span className="font-semibold" style={{ color: 'var(--theme-text-primary)' }}>
                  {downFormatted}
                </span>
              </div>
              <div
                className="w-full h-2 rounded-full overflow-hidden"
                style={{ background: 'var(--theme-track, rgba(255, 255, 255, 0.08))' }}
              >
                <div
                  className="h-full rounded-full transition-[width,background-color] duration-300"
                  style={{
                    width: `${downBarPercent}%`,
                    background:
                      'linear-gradient(90deg, var(--theme-accent) 0%, var(--theme-accent-warm, var(--theme-accent)) 100%)',
                  }}
                />
              </div>
            </div>

            <div
              className="flex-1 px-3 py-2 rounded-xl border flex flex-col gap-1.5 min-w-[132px]"
              style={{
                background: 'var(--theme-track, rgba(255, 255, 255, 0.04))',
                borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.07))',
              }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                <span
                  className="flex items-center gap-1 font-medium"
                  style={{ color: 'var(--theme-text-secondary)' }}
                >
                  <ArrowUp className="w-3 h-3 text-[var(--theme-accent)]" strokeWidth={2.2} />
                  <span>Up</span>
                </span>
                <span className="font-semibold" style={{ color: 'var(--theme-text-primary)' }}>
                  {upFormatted}
                </span>
              </div>
              <div
                className="w-full h-2 rounded-full overflow-hidden"
                style={{ background: 'var(--theme-track, rgba(255, 255, 255, 0.08))' }}
              >
                <div
                  className="h-full rounded-full transition-[width,background-color] duration-300"
                  style={{
                    width: `${upBarPercent}%`,
                    background:
                      'linear-gradient(90deg, var(--theme-accent) 0%, var(--theme-accent-warm, var(--theme-accent)) 100%)',
                  }}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 w-full justify-center">
            <div
              className="flex-1 px-3 py-2 rounded-xl border flex items-center justify-between gap-2 min-w-[132px]"
              style={{
                background: 'var(--theme-track, rgba(255, 255, 255, 0.04))',
                borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.07))',
              }}
            >
              <div className="flex flex-col">
                <span
                  className="flex items-center gap-1 text-[11px] font-mono font-medium"
                  style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
                >
                  <ArrowDown className="w-3 h-3 text-[var(--theme-snow)]" strokeWidth={2.2} />
                  <span>Down</span>
                </span>
                <span
                  className="font-semibold text-xs font-mono"
                  style={{ color: 'var(--theme-text-primary)' }}
                >
                  {downFormatted}
                </span>
              </div>
              <SparklineMini
                data={netDownHistory}
                color="var(--theme-snow)"
                width={140}
                height={26}
              />
            </div>

            <div
              className="flex-1 px-3 py-2 rounded-xl border flex items-center justify-between gap-2 min-w-[132px]"
              style={{
                background: 'var(--theme-track, rgba(255, 255, 255, 0.04))',
                borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.07))',
              }}
            >
              <div className="flex flex-col">
                <span
                  className="flex items-center gap-1 text-[11px] font-mono font-medium"
                  style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
                >
                  <ArrowUp className="w-3 h-3 text-[var(--theme-ok)]" strokeWidth={2.2} />
                  <span>Up</span>
                </span>
                <span
                  className="font-semibold text-xs font-mono"
                  style={{ color: 'var(--theme-text-primary)' }}
                >
                  {upFormatted}
                </span>
              </div>
              <SparklineMini data={netUpHistory} color="var(--theme-ok)" width={140} height={26} />
            </div>
          </div>
        )}
      </div>

      {/* Expandable Details Drawer: Per-Core CPU Thread Bars + Top 5 Processes Table */}
      {detailsOpen && (
        <div
          ref={detailsRef}
          className="grid grid-cols-12 gap-2.5 shrink-0 pb-1 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200"
        >
          {/* Left 6 Cols: Per-Core CPU Thread Utilization Bars */}
          <div
            className="col-span-6 bento-card p-3 flex flex-col justify-between gap-2"
            style={{
              background: 'var(--theme-card, rgba(255, 255, 255, 0.04))',
              borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
            }}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-mono uppercase tracking-widest flex items-center gap-1.5 font-semibold"
                style={{ color: 'var(--theme-accent, #cba6f7)' }}
              >
                <Cpu className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Per-Core Thread Utilization ({coreUsages.length})</span>
              </span>
              <span
                className="text-[11px] font-mono tabular-nums"
                style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
              >
                {cpuUsage}% Avg{cpuTempC !== null ? ` • ${cpuTempC}°C` : ''}
              </span>
            </div>

            {coreUsages.length === 0 && (
              <div
                className="py-3 text-center text-[11px] font-mono"
                style={{ color: 'var(--theme-text-secondary)' }}
              >
                Waiting for per-core data…
              </div>
            )}
            <div className="grid grid-cols-4 gap-1.5">
              {coreUsages.map((load, idx) => (
                <div
                  key={idx}
                  className="p-1.5 rounded-xl border flex flex-col gap-1"
                  style={{
                    background: 'var(--theme-track, rgba(255, 255, 255, 0.04))',
                    borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.06))',
                  }}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span
                      style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.68))' }}
                    >
                      C{idx}
                    </span>
                    <span
                      className="font-semibold"
                      style={{ color: 'var(--theme-text-primary, #cdd6f4)' }}
                    >
                      {load}%
                    </span>
                  </div>
                  <div
                    className="w-full h-1.5 rounded-full overflow-hidden"
                    style={{ background: 'var(--theme-track, rgba(255, 255, 255, 0.08))' }}
                  >
                    <div
                      className="h-full rounded-full transition-[width,background-color] duration-300"
                      style={{
                        width: `${Math.max(4, load)}%`,
                        background:
                          'linear-gradient(90deg, var(--theme-accent, #cba6f7) 0%, var(--theme-snow) 100%)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Disk & Memory Summary Footer */}
            <div
              className="flex items-center justify-between pt-1.5 border-t text-[11px] font-mono tabular-nums"
              style={{
                borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.06))',
                color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))',
              }}
            >
              <span className="flex items-center gap-1 whitespace-nowrap">
                <MemoryStick className="w-3 h-3 text-[var(--theme-snow)]" />
                RAM: {ramUsedGb.toFixed(1)} / {ramTotalGb.toFixed(1)} GiB ({ramUsage}%)
              </span>
              <span
                className="flex items-center gap-1 whitespace-nowrap"
                title={`${storageFreeGb} GiB free`}
              >
                <HardDrive className="w-3 h-3 text-[var(--theme-ok)]" />
                Disk: {diskUsedGb} / {diskTotalGb} GiB
              </span>
            </div>
          </div>

          {/* Right 6 Cols: Top 5 Resource-Consuming Processes Table */}
          <div
            className="col-span-6 bento-card p-3 flex flex-col justify-between gap-2"
            style={{
              background: 'var(--theme-card, rgba(255, 255, 255, 0.04))',
              borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
            }}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-mono uppercase tracking-widest flex items-center gap-1.5 font-semibold"
                style={{ color: 'var(--theme-accent, #cba6f7)' }}
              >
                <Layers className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Top 5 Resource Processes</span>
              </span>
              <span
                className="text-[11px] font-mono"
                style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
              >
                {stats.username || 'user'}@{stats.hostname}
              </span>
            </div>

            {/* Table Header */}
            <div
              className="grid grid-cols-12 px-2 py-1 rounded-lg text-[11px] font-mono uppercase tracking-wider"
              style={{
                background: 'var(--theme-track, rgba(255, 255, 255, 0.04))',
                color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.68))',
              }}
            >
              <span className="col-span-5">Process Name</span>
              <span className="col-span-2 text-right">PID</span>
              <span className="col-span-2 text-right">CPU %</span>
              <span className="col-span-2 text-right">Mem</span>
              <span className="col-span-1 text-right" aria-hidden="true" />
            </div>

            {/* Process Rows */}
            <div className="space-y-1">
              {topProcesses.length === 0 && (
                <div
                  className="py-3 text-center text-[11px] font-mono"
                  style={{ color: 'var(--theme-text-secondary)' }}
                >
                  Waiting for process data…
                </div>
              )}
              {topProcesses.map((proc) => (
                <div
                  key={`${proc.pid}-${proc.name}`}
                  className="grid grid-cols-12 items-center px-2 py-1 rounded-lg text-[11px] font-mono tabular-nums border"
                  style={{
                    background: 'var(--theme-track, rgba(255, 255, 255, 0.025))',
                    borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.05))',
                  }}
                >
                  <span
                    className="col-span-5 truncate font-medium pr-2"
                    style={{ color: 'var(--theme-text-primary, #cdd6f4)' }}
                    title={proc.name}
                  >
                    {proc.name}
                  </span>
                  <span
                    className="col-span-2 text-right text-[11px]"
                    style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.65))' }}
                  >
                    {proc.pid}
                  </span>
                  <span
                    className="col-span-2 text-right font-semibold"
                    style={{ color: 'var(--theme-accent, #cba6f7)' }}
                  >
                    {formatProcessCpu(proc.cpu_usage)}
                  </span>
                  <span
                    className="col-span-2 text-right text-[11px]"
                    style={{ color: 'var(--theme-text-secondary)' }}
                  >
                    {Math.round(proc.memory_mb)}M
                  </span>
                  <span className="col-span-1 flex justify-end">
                    {confirmKillPid === proc.pid ? (
                      <button
                        type="button"
                        onClick={() => void handleConfirmKill(proc)}
                        className="px-1 py-0.5 rounded text-[11px] font-bold border pointer-events-auto cursor-pointer"
                        style={{
                          background: 'var(--theme-danger-soft)',
                          borderColor: 'var(--theme-danger)',
                          color: 'var(--theme-danger)',
                        }}
                        title={`Confirm ending ${proc.name}`}
                      >
                        End
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmKillPid(proc.pid)}
                        aria-label={`End ${proc.name}`}
                        title={`End ${proc.name} (PID ${proc.pid})`}
                        className="p-0.5 rounded text-[var(--theme-text-secondary)] hover:text-[var(--theme-danger)] transition-colors pointer-events-auto cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                </div>
              ))}
              {killStatus && (
                <div
                  role={killStatus.error ? 'alert' : 'status'}
                  className="text-[11px] font-mono text-center pt-0.5"
                  style={{
                    color: killStatus.error ? 'var(--theme-danger)' : 'var(--theme-accent)',
                  }}
                >
                  {killStatus.text}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
