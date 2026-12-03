import { pad } from './util';

/** Local calendar date as YYYY-MM-DD (never UTC). */
export const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export interface RemindDraft {
  text: string;
  date: string;
  time: string;
}

const REMIND_RE = /^\s*:?\s*remind(?:\s+me)?\s+(.+?)\s*$/i;
const TRAILING_TIME_RE = /\s+(\d{1,2}):(\d{2})$/;

/**
 * `remind <text> [HH:MM]` → a draft. With a time it lands today, or tomorrow when that time has
 * already passed; without one it is set an hour from `now`.
 */
export function parseRemind(query: string, now: Date): RemindDraft | null {
  const m = REMIND_RE.exec(query);
  if (!m) return null;
  let text = m[1];
  const t = TRAILING_TIME_RE.exec(text);
  const hh = t ? Number(t[1]) : -1;
  const mm = t ? Number(t[2]) : -1;
  const when = new Date(now);
  if (t && hh < 24 && mm < 60) {
    text = text.slice(0, t.index).trim();
    when.setHours(hh, mm, 0, 0);
    if (when.getTime() <= now.getTime()) when.setDate(when.getDate() + 1);
  } else {
    when.setTime(now.getTime() + 60 * 60 * 1000);
  }
  if (!text) return null;
  return { text, date: isoDate(when), time: `${pad(when.getHours())}:${pad(when.getMinutes())}` };
}

/** "today" / "tomorrow" / "wed 12 nov" for a YYYY-MM-DD date, relative to `today`. */
export function relDay(date: string, today: Date): string {
  const d = new Date(`${date}T12:00:00`);
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const diff = Math.round((d.getTime() - t0.getTime()) / 86_400_000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  const wd = d.toLocaleString('en', { weekday: 'short' }).toLowerCase();
  const mo = d.toLocaleString('en', { month: 'short' }).toLowerCase();
  return `${wd} ${d.getDate()} ${mo}`;
}

/** Sort key for a reminder (missing time sorts as 09:00, matching what the host schedules). */
export const remindKey = (r: { date: string; time?: string }): string =>
  `${r.date}T${r.time || '09:00'}`;
