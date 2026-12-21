import { useSyncExternalStore } from 'react';

/**
 * Live audio spectrum, kept outside React state on purpose: it changes 25 times per second, and
 * holding it in the app root re-rendered every view at that rate. App.tsx is the only writer; the
 * visualizers subscribe here, so nothing else re-renders while music plays.
 */
export const SILENT_BANDS: readonly number[] = new Array<number>(40).fill(0);

let bands: readonly number[] = SILENT_BANDS;
const listeners = new Set<() => void>();

export function getSpectrum(): readonly number[] {
  return bands;
}

export function setSpectrum(next: readonly number[]): void {
  // Silence arrives as identical zero frames: keep the old array so subscribers do nothing.
  if (next === bands) return;
  if (next.length === bands.length && next.every((value, i) => value === bands[i])) return;
  bands = next;
  for (const listener of listeners) listener();
}

export function subscribeSpectrum(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Re-renders the calling component on every spectrum frame: use it in leaf components only. */
export function useSpectrum(): readonly number[] {
  return useSyncExternalStore(subscribeSpectrum, getSpectrum);
}
