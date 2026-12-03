import { useEffect, useRef } from 'react';

export type TickFn = (now: number, dt: number) => void;

/**
 * One requestAnimationFrame loop shared by every canvas, seek bar and physics step in the shell.
 * It stops while nothing is subscribed, while the document is hidden and while the panel is parked.
 */
const subscribers = new Set<TickFn>();
let frameId = 0;
let lastFrame = 0;
let suspended = false;
let throttled = false;
const THROTTLED_INTERVAL_MS = 250;

function loop(now: number): void {
  frameId = requestAnimationFrame(loop);
  if (throttled && now - lastFrame < THROTTLED_INTERVAL_MS) return;
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  for (const fn of subscribers) fn(now, dt);
}

function sync(): void {
  const shouldRun = subscribers.size > 0 && !suspended && !document.hidden;
  if (shouldRun && frameId === 0) {
    lastFrame = performance.now();
    frameId = requestAnimationFrame(loop);
  } else if (!shouldRun && frameId !== 0) {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

export function subscribeTick(fn: TickFn): () => void {
  subscribers.add(fn);
  sync();
  return () => {
    subscribers.delete(fn);
    sync();
  };
}

/** Reduced motion: ticks still run (clocks and meters stay correct) but only a few times a second. */
export function setTickThrottled(value: boolean): void {
  throttled = value;
}

/** Parks the loop (panel closed) without dropping subscribers. */
export function setTickSuspended(value: boolean): void {
  suspended = value;
  sync();
}

/** Re-evaluates the loop when the document is shown/hidden. Returns the cleanup. */
export function watchDocumentVisibility(): () => void {
  document.addEventListener('visibilitychange', sync);
  return () => {
    document.removeEventListener('visibilitychange', sync);
  };
}

export function useTick(fn: TickFn): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => subscribeTick((now, dt) => latest.current(now, dt)), []);
}
