import type { SystemStats } from '../../../services/hostBridge';

export const HISTORY_LEN = 60;

export interface History {
  cpu: number[];
  ram: number[];
  gpu: number[];
  down: number[];
  up: number[];
}

export function createHistory(): History {
  const blank = () => new Array<number>(HISTORY_LEN).fill(0);
  return { cpu: blank(), ram: blank(), gpu: blank(), down: blank(), up: blank() };
}

function push(arr: number[], v: number): void {
  arr.push(Number.isFinite(v) ? v : 0);
  if (arr.length > HISTORY_LEN) arr.shift();
}

/** Appends one sample of the live stats to every rolling series. */
export function pushHistory(h: History, s: SystemStats): void {
  push(h.cpu, s.cpu_usage);
  push(h.ram, s.ram_usage);
  push(h.gpu, s.gpu_usage ?? 0);
  push(h.down, s.net_down_kbps);
  push(h.up, s.net_up_kbps);
}
