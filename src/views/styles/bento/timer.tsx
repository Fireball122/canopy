import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { showNotification } from '../../../services/hostBridge';
import type { ToastFn } from './toast';

export type TimerMode = 'focus' | 'break';

export interface TimerState {
  left: number;
  total: number;
  run: boolean;
  mode: TimerMode;
  sess: number;
}

export interface Timer extends TimerState {
  toggle: () => void;
  reset: () => void;
  skip: () => void;
  preset: (minutes: number) => void;
}

export const TimerContext = createContext<Timer | null>(null);

export function useTimer(): Timer {
  const timer = useContext(TimerContext);
  if (!timer) {
    throw new Error('useTimer must be used inside <TimerContext.Provider>');
  }
  return timer;
}

const FOCUS_SECS = 1500;
const BREAK_SECS = 300;

/** Pomodoro that survives widget removal and keeps time while the panel is parked. */
export function useTimerState(toast: ToastFn): Timer {
  const [state, setState] = useState<TimerState>({
    left: FOCUS_SECS,
    total: FOCUS_SECS,
    run: false,
    mode: 'focus',
    sess: 0,
  });
  const endsAt = useRef(0);
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);

  const advance = useCallback(
    (skipped: boolean) => {
      const current = latest.current;
      const toBreak = current.mode === 'focus';
      const next: TimerState = {
        mode: toBreak ? 'break' : 'focus',
        total: toBreak ? BREAK_SECS : FOCUS_SECS,
        left: toBreak ? BREAK_SECS : FOCUS_SECS,
        sess: toBreak ? Math.min(4, current.sess + (skipped ? 0 : 1)) : current.sess,
        run: !skipped && current.run,
      };
      if (next.run) endsAt.current = Date.now() + next.left * 1000;
      setState(next);
      if (!skipped) {
        const message = toBreak ? 'Focus done — take 5' : 'Back to focus';
        toast(message, { icon: 'timer', ms: 2400 });
        showNotification(message, 'Canopy Timer').catch((error: unknown) =>
          console.warn('[bento] timer notification failed', error),
        );
      }
    },
    [toast],
  );

  useEffect(() => {
    if (!state.run) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, (endsAt.current - Date.now()) / 1000);
      if (left <= 0) advance(false);
      else setState((s) => (s.run ? { ...s, left } : s));
    }, 250);
    return () => window.clearInterval(id);
  }, [state.run, advance]);

  const toggle = useCallback(() => {
    setState((s) => {
      if (!s.run) endsAt.current = Date.now() + s.left * 1000;
      return { ...s, run: !s.run };
    });
  }, []);

  const reset = useCallback(() => setState((s) => ({ ...s, left: s.total, run: false })), []);
  const skip = useCallback(() => advance(true), [advance]);
  const preset = useCallback((minutes: number) => {
    const total = minutes * 60;
    setState((s) => ({ ...s, mode: 'focus', total, left: total, run: false }));
  }, []);

  return useMemo(
    () => ({ ...state, toggle, reset, skip, preset }),
    [state, toggle, reset, skip, preset],
  );
}
