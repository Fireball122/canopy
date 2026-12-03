import { createContext, useContext, useSyncExternalStore } from 'react';
import type { SystemStats } from '../../../services/hostBridge';

export type HistKey = 'cpu' | 'gpu' | 'ram' | 'gpuT' | 'down' | 'up';

/** Samples kept per series (the sparkline's full width). */
export const HISTORY = 60;

/**
 * Rolling history behind every sparkline. Host stats arrive every ~1.5 s. A series only ever
 * holds real samples: a sensor the host cannot read (`null`) adds nothing, so peaks and averages
 * never include placeholder zeros.
 */
export class Telemetry {
  readonly hist: Record<HistKey, number[]> = {
    cpu: [],
    gpu: [],
    ram: [],
    gpuT: [],
    down: [],
    up: [],
  };

  private version = 0;
  private readonly listeners = new Set<() => void>();

  getVersion = (): number => this.version;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private bump(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  private push(key: HistKey, value: number | null | undefined): void {
    if (value === null || value === undefined || !Number.isFinite(value)) return;
    const series = this.hist[key];
    series.push(value);
    if (series.length > HISTORY) series.shift();
  }

  sample(stats: SystemStats): void {
    this.push('cpu', stats.cpu_usage);
    this.push('gpu', stats.gpu_usage);
    this.push('ram', stats.ram_usage);
    this.push('gpuT', stats.gpu_temp_c);
    this.push('down', stats.net_down_kbps);
    this.push('up', stats.net_up_kbps);
    this.bump();
  }

  /** Highest sample seen, or `null` before the first real sample. */
  peak(key: HistKey): number | null {
    const series = this.hist[key];
    return series.length === 0 ? null : Math.max(...series);
  }

  /** Mean of the real samples, or `null` before the first one. */
  average(key: HistKey): number | null {
    const series = this.hist[key];
    return series.length === 0 ? null : series.reduce((sum, v) => sum + v, 0) / series.length;
  }
}

export const TelemetryContext = createContext<Telemetry | null>(null);

/** Returns the store and re-renders on every new sample. */
export function useTelemetry(): Telemetry {
  const telemetry = useContext(TelemetryContext);
  if (!telemetry) {
    throw new Error('useTelemetry must be used inside <TelemetryContext.Provider>');
  }
  useSyncExternalStore(telemetry.subscribe, telemetry.getVersion);
  return telemetry;
}
