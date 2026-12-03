import { useEffect, useState } from 'react';

/** Reminder store shared with the classic calendar card (same key, same event). */
const STORAGE_KEY = 'shell_calendar_events';

export interface CalendarEvent {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  text: string;
  /** HH:MM, 24h */
  time?: string;
}

function readEvents(): CalendarEvent[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CalendarEvent =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as CalendarEvent).id === 'string' &&
        typeof (item as CalendarEvent).date === 'string' &&
        typeof (item as CalendarEvent).text === 'string' &&
        ((item as CalendarEvent).time === undefined ||
          typeof (item as CalendarEvent).time === 'string'),
    );
  } catch (error) {
    console.warn('[bento] could not read calendar reminders', error);
    return [];
  }
}

export function useCalendarEvents(): CalendarEvent[] {
  const [events, setEvents] = useState<CalendarEvent[]>(readEvents);

  useEffect(() => {
    const sync = () => setEvents(readEvents());
    window.addEventListener('calendar-events-updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('calendar-events-updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return events;
}

export function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatEventTime(time: string | undefined, twelveHour: boolean): string {
  if (!time) return 'All day';
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match || !twelveHour) return time;
  const h = Number(match[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${match[2]} ${h >= 12 ? 'PM' : 'AM'}`;
}
