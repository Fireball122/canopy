/** Host values that change faster than the shell should re-render: the playhead and the clock. */
export interface TickSnapshot {
  /** Playback position in seconds. */
  position: number;
  /** Wall-clock time in epoch milliseconds. */
  nowMs: number;
}

export interface TickStore {
  get: () => TickSnapshot;
  set: (position: number, nowMs: number) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * External store read through `useSyncExternalStore`. Writes notify listeners only when a value
 * actually changes; each subscriber selects a primitive and re-renders only when that changes.
 */
export function createTickStore(initial: TickSnapshot): TickStore {
  let snap = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => snap,
    set(position, nowMs) {
      if (position === snap.position && nowMs === snap.nowMs) return;
      snap = { position, nowMs };
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
