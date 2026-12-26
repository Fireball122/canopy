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
import { setTimerAlerts } from '../../../services/hostBridge';
import {
  catchUp,
  FOCUS_SECS,
  finishedMessage,
  nextPhase,
  type TimerState,
  timerAlerts,
} from './timer-phases';
import type { ToastFn } from './toast';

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

/** A finish older than this was already announced by the host while the panel was closed. */
const TOAST_FRESH_MS = 5000;

/**
 * Pomodoro that survives widget removal. The page is suspended while the panel is closed, so the
 * host announces the end of each phase and the page only catches up when it is awake.
 */
export function useTimerState(toast: ToastFn): Timer {
  const [state, setState] = useState<TimerState>({
    left: FOCUS_SECS,
    total: FOCUS_SECS,
    run: false,
    mode: 'focus',
    sess: 0,
    endsAt: 0,
  });
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  }, [state]);

  useEffect(() => {
    if (!state.run) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      const { endsAt, mode } = latest.current;
      setState((s) => catchUp(s, now));
      if (now >= endsAt && now - endsAt < TOAST_FRESH_MS) {
        toast(finishedMessage(mode), { icon: 'timer', ms: 2400 });
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [state.run, toast]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: endsAt identifies the running phase; `left` changes four times a second
  useEffect(() => {
    sendAlerts(timerAlerts(state));
  }, [state.run, state.endsAt]);
  useEffect(() => () => sendAlerts([]), []);

  const toggle = useCallback(() => {
    const now = Date.now();
    setState((s) => ({ ...s, run: !s.run, endsAt: now + s.left * 1000 }));
  }, []);

  const reset = useCallback(() => setState((s) => ({ ...s, left: s.total, run: false })), []);
  const skip = useCallback(() => setState((s) => nextPhase(s, true)), []);
  const preset = useCallback((minutes: number) => {
    const total = minutes * 60;
    setState((s) => ({ ...s, mode: 'focus', total, left: total, run: false }));
  }, []);

  return useMemo(
    () => ({ ...state, toggle, reset, skip, preset }),
    [state, toggle, reset, skip, preset],
  );
}

function sendAlerts(alerts: { at: number; message: string }[]): void {
  setTimerAlerts(alerts).catch((error: unknown) =>
    console.warn('[bento] timer alerts not scheduled', error),
  );
}
