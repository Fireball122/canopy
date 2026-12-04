import { useEffect, useState } from 'react';
import { setReminders } from '../../../services/hostBridge';
import { warn } from './model';

/** Reminder shape shared with the classic CalendarCard (`shell_calendar_events`). */
export interface CalendarEvent {
  id: string;
  date: string;
  text: string;
  time?: string;
}

const STORAGE_KEY = 'shell_calendar_events';

function isCalendarEvent(e: unknown): e is CalendarEvent {
  if (typeof e !== 'object' || e === null) return false;
  return (
    'id' in e &&
    typeof e.id === 'string' &&
    'date' in e &&
    typeof e.date === 'string' &&
    'text' in e &&
    typeof e.text === 'string' &&
    (!('time' in e) || e.time === undefined || typeof e.time === 'string')
  );
}

function readEvents(): CalendarEvent[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isCalendarEvent);
  } catch (err) {
    warn('could not read calendar reminders', err);
    return [];
  }
}

/** Reminders from the app calendar, re-read on storage changes and once a minute. */
export function useCalendarEvents(minuteKey: number): CalendarEvent[] {
  const [events, setEvents] = useState<CalendarEvent[]>(readEvents);
  // biome-ignore lint/correctness/useExhaustiveDependencies: minuteKey is the refresh trigger
  useEffect(() => {
    setEvents(readEvents());
  }, [minuteKey]);
  useEffect(() => {
    const onChange = () => setEvents(readEvents());
    // `storage` only fires for other windows; the in-app store announces edits with its own event.
    window.addEventListener('storage', onChange);
    window.addEventListener('calendar-events-updated', onChange);
    return () => {
      window.removeEventListener('storage', onChange);
      window.removeEventListener('calendar-events-updated', onChange);
    };
  }, []);
  return events;
}

/** Keeps the host's reminder schedule in step with the stored reminders (also after a restart). */
export function useReminderHostSync(): void {
  const events = useCalendarEvents(0);
  useEffect(() => {
    setReminders(events.map((e) => ({ id: e.id, text: e.text, date: e.date, time: e.time }))).catch(
      (err: unknown) => warn('could not schedule reminders with the host', err),
    );
  }, [events]);
}

export const isoDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface NextEvent {
  text: string;
  at: Date;
}

/** The soonest reminder that has not passed yet. */
export function nextEvent(events: readonly CalendarEvent[], now: Date): NextEvent | null {
  let best: NextEvent | null = null;
  for (const e of events) {
    const [h, m] = (e.time ?? '09:00').split(':').map(Number);
    const at = new Date(`${e.date}T00:00:00`);
    if (Number.isNaN(at.getTime())) continue;
    at.setHours(h || 0, m || 0, 0, 0);
    if (at.getTime() < now.getTime() - 60_000) continue;
    if (!best || at.getTime() < best.at.getTime()) best = { text: e.text, at };
  }
  return best;
}
