import { useCallback, useEffect, useRef } from 'react';

/**
 * Leading + trailing throttle for slider drags: the host call goes out at most once per `ms`,
 * and the last value always lands (so the final position is never dropped).
 */
export function useThrottled<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
): (...args: A) => void {
  const latest = useRef(fn);
  latest.current = fn;
  const lastRun = useRef(0);
  const pending = useRef<{ args: A; timer: number } | null>(null);

  useEffect(
    () => () => {
      if (pending.current) window.clearTimeout(pending.current.timer);
    },
    [],
  );

  return useCallback(
    (...args: A) => {
      const wait = ms - (Date.now() - lastRun.current);
      if (pending.current) {
        window.clearTimeout(pending.current.timer);
        pending.current = null;
      }
      if (wait <= 0) {
        lastRun.current = Date.now();
        latest.current(...args);
        return;
      }
      pending.current = {
        args,
        timer: window.setTimeout(() => {
          pending.current = null;
          lastRun.current = Date.now();
          latest.current(...args);
        }, wait),
      };
    },
    [ms],
  );
}

/** True when the event target is somewhere the user types (shortcuts must stay out of the way). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest('input, textarea, select, [contenteditable="true"]') !== null;
}
