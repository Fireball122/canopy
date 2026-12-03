import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getWallpapers, type WallpaperEntry } from '../../../services/hostBridge';
import type { Reminder } from '../useReminders';
import type { IconName } from './icons';

/** Wallpaper entries from the host, fetched while `enabled` and again on `reload()`. */
export function useWallpapers(enabled: boolean): [WallpaperEntry[], () => void] {
  const [list, setList] = useState<WallpaperEntry[]>([]);
  const reload = useCallback(() => {
    getWallpapers()
      .then(setList)
      .catch((err: unknown) => console.warn('[aurora] could not read wallpapers', err));
  }, []);
  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);
  return [list, reload];
}

/** Stable callback that runs at most once per `ms`, always delivering the latest value last. */
export function useThrottled<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
): (...args: A) => void {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  const last = useRef(0);
  const timer = useRef<number | null>(null);
  const pending = useRef<A | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  return useCallback(
    (...args: A) => {
      const now = performance.now();
      const wait = ms - (now - last.current);
      if (wait <= 0) {
        last.current = now;
        latest.current(...args);
        return;
      }
      pending.current = args;
      if (timer.current === null) {
        timer.current = window.setTimeout(() => {
          timer.current = null;
          last.current = performance.now();
          const a = pending.current;
          pending.current = null;
          if (a) latest.current(...a);
        }, wait);
      }
    },
    [ms],
  );
}

export interface NextReminder {
  id: string;
  text: string;
  /** Local date-time of the reminder. */
  at: Date;
  timed: boolean;
}

/** Local date-time of a stored reminder; untimed reminders count as the end of their day. */
export function reminderMoment(r: Reminder): NextReminder | null {
  const [y, m, d] = r.date.split('-').map(Number);
  if (!y || !m || !d) return null;
  const timed = Boolean(r.time && /^\d{1,2}:\d{2}$/.test(r.time));
  const [hh, mm] = timed && r.time ? r.time.split(':').map(Number) : [23, 59];
  return { id: r.id, text: r.text, at: new Date(y, m - 1, d, hh, mm), timed };
}

/** Upcoming reminders (not yet past this minute), earliest first. */
export function useUpcomingReminders(reminders: Reminder[], now: Date): NextReminder[] {
  const minute = Math.trunc(now.getTime() / 60000);
  return useMemo(() => {
    const nowMs = minute * 60000;
    const out: NextReminder[] = [];
    for (const r of reminders) {
      const at = reminderMoment(r);
      if (at && at.at.getTime() >= nowMs) out.push(at);
    }
    return out.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [reminders, minute]);
}

/** Open-Meteo WMO code → sprite icon. */
export function weatherIcon(code: number): IconName {
  if (code === 0) return 'sun';
  if (code === 1 || code === 2) return 'cloudsun';
  if (code === 3 || (code >= 45 && code <= 48)) return 'cloud';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'bolt';
  return 'cloudsun';
}
