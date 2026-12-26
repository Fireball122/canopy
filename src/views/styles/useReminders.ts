import { useCallback, useEffect, useState } from 'react';
import { setReminders } from '../../services/hostBridge';

export interface Reminder {
  id: string;
  date: string; // YYYY-MM-DD
  text: string;
  time?: string; // HH:MM
}

// Same store + event the classic CalendarCard uses, so reminders stay in sync across styles.
const STORAGE_KEY = 'shell_calendar_events';
const EVENT = 'calendar-events-updated';

function isReminder(v: unknown): v is Reminder {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as Reminder).id === 'string' &&
    typeof (v as Reminder).date === 'string' &&
    typeof (v as Reminder).text === 'string' &&
    ((v as Reminder).time === undefined || typeof (v as Reminder).time === 'string')
  );
}

function readAll(): Reminder[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isReminder) : [];
  } catch (err) {
    console.warn('[styles] could not read reminders', err);
    return [];
  }
}

/**
 * Hands the stored reminders to the host at startup and after every change. Mounted once by the app,
 * so scheduling does not depend on which style or widget is visible.
 */
export function useReminderHostSync(): void {
  const { reminders } = useReminders();
  useEffect(() => {
    setReminders(
      reminders.map((r) => ({ id: r.id, text: r.text, date: r.date, time: r.time })),
    ).catch((err: unknown) => console.warn('Could not schedule reminders with the host:', err));
  }, [reminders]);
}

export function useReminders(): {
  reminders: Reminder[];
  add: (date: string, text: string, time: string) => void;
  remove: (id: string) => void;
} {
  const [reminders, setList] = useState<Reminder[]>(readAll);

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      setList(Array.isArray(detail) ? detail.filter(isReminder) : readAll());
    };
    window.addEventListener(EVENT, onUpdate);
    return () => window.removeEventListener(EVENT, onUpdate);
  }, []);

  const commit = useCallback((next: Reminder[]) => {
    setList(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (err) {
      console.warn('[styles] could not persist reminders', err);
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  }, []);

  const add = useCallback(
    (date: string, text: string, time: string) => {
      const id = `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      commit([...readAll(), { id, date, text, time: time || '09:00' }]);
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => commit(readAll().filter((r) => r.id !== id)),
    [commit],
  );

  return { reminders, add, remove };
}
