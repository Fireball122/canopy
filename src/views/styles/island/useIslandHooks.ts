import { useEffect, useRef, useState } from 'react';
import type { SystemStats } from '../../../services/hostBridge';
import type { Telemetry } from './context';
import { clamp } from './model';

const HISTORY = 60;

/** True while the document is visible (the host hides the WebView, not just the panel). */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}

function readOpen(detail: unknown): boolean | null {
  if (typeof detail === 'boolean') return detail;
  if (detail && typeof detail === 'object' && 'open' in detail) {
    const value = detail.open;
    if (typeof value === 'boolean') return value;
  }
  return null;
}

/**
 * The host's open flag, or `null` until the host has reported it once. Unlike `usePanelOpen` it does
 * not assume "open" before the first event, so a pill-resident window never flashes the full panel.
 */
export function useHostOpen(): boolean | null {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const onEvent = (event: Event) => {
      const next = readOpen((event as CustomEvent<unknown>).detail);
      if (next !== null) setOpen(next);
    };
    window.addEventListener('canopy:set-open', onEvent);
    window.addEventListener('toggle-dropdown', onEvent);
    return () => {
      window.removeEventListener('canopy:set-open', onEvent);
      window.removeEventListener('toggle-dropdown', onEvent);
    };
  }, []);
  return open;
}

function push(list: number[], value: number): number[] {
  return [...list.slice(list.length >= HISTORY ? 1 : 0), value];
}

/** Rolling 60-sample histories for the sparklines, appended whenever fresh stats arrive. */
export function useTelemetry(stats: SystemStats): Telemetry {
  const [hist, setHist] = useState<Telemetry>(() => ({
    cpu: [stats.cpu_usage],
    gpu: [stats.gpu_usage ?? 0],
    ram: [stats.ram_used_gb],
    down: [stats.net_down_kbps],
    up: [stats.net_up_kbps],
  }));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setHist((prev) => ({
      cpu: push(prev.cpu, stats.cpu_usage),
      gpu: push(prev.gpu, stats.gpu_usage ?? 0),
      ram: push(prev.ram, stats.ram_used_gb),
      down: push(prev.down, stats.net_down_kbps),
      up: push(prev.up, stats.net_up_kbps),
    }));
  }, [stats]);
  return hist;
}

/** Fits a 850x440 stage into the element, mirroring the concept's `fit()` (0.5x–1.7x). */
export function fitScale(width: number, height: number): number {
  return clamp(Math.min(width / 850, height / 430), 0.5, 1.7);
}
