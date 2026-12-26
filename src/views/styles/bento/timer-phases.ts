export type TimerMode = 'focus' | 'break';

export interface TimerState {
  left: number;
  total: number;
  run: boolean;
  mode: TimerMode;
  sess: number;
  /** Epoch ms at which the running phase ends. */
  endsAt: number;
}

export const FOCUS_SECS = 1500;
const BREAK_SECS = 300;
/** Focus and break follow each other on their own; with nobody around that stops after four rounds. */
const UNATTENDED_PHASES = 8;

export function nextPhase(current: TimerState, skipped: boolean): TimerState {
  const toBreak = current.mode === 'focus';
  const total = toBreak ? BREAK_SECS : FOCUS_SECS;
  return {
    mode: toBreak ? 'break' : 'focus',
    total,
    left: total,
    sess: toBreak ? Math.min(4, current.sess + (skipped ? 0 : 1)) : current.sess,
    run: !skipped && current.run,
    // Counted from the end of the previous phase, which the page may have slept through.
    endsAt: current.endsAt + total * 1000,
  };
}

export const finishedMessage = (mode: TimerMode): string =>
  mode === 'focus' ? 'Focus done — take 5' : 'Back to focus';

/** Where a running timer stands at `now`, however many phases have ended since the last look. */
export function catchUp(state: TimerState, now: number): TimerState {
  let current = state;
  for (let ended = 0; current.run && now >= current.endsAt; ended++) {
    current = nextPhase(current, false);
    if (ended + 1 >= UNATTENDED_PHASES) current = { ...current, run: false };
  }
  return current.run ? { ...current, left: (current.endsAt - now) / 1000 } : current;
}

/** What the host has to announce while the page sleeps, soonest first. */
export function timerAlerts(state: TimerState): { at: number; message: string }[] {
  if (!state.run) return [];
  const alerts: { at: number; message: string }[] = [];
  let current = state;
  while (alerts.length < UNATTENDED_PHASES) {
    alerts.push({ at: current.endsAt, message: finishedMessage(current.mode) });
    current = nextPhase(current, false);
  }
  return alerts;
}
