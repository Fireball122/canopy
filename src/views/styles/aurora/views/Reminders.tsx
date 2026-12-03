import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { NextReminder } from '../hooks';
import { Ic } from '../icons';
import { Seg } from '../Slider';

interface RemindersProps {
  /** Upcoming reminders, earliest first. */
  upcoming: NextReminder[];
  now: Date;
  h24: boolean;
  onAdd: (date: string, text: string, time: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

type DayChoice = 'today' | 'tomorrow' | 'custom';

const DAY_OPTIONS: ReadonlyArray<{ value: DayChoice; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
];

const pad = (n: number): string => String(n).padStart(2, '0');

/** Local (not UTC) YYYY-MM-DD. */
const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function shiftDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

/** First sensible slot: the next full hour (rolling over to tomorrow after 23:00). */
function defaultSlot(now: Date): { date: string; time: string } {
  const h = now.getHours() + 1;
  if (h >= 24) return { date: isoDate(shiftDays(now, 1)), time: '09:00' };
  return { date: isoDate(now), time: `${pad(h)}:00` };
}

function whenLabel(r: NextReminder, now: Date, h24: boolean): string {
  const today = isoDate(now);
  const tomorrow = isoDate(shiftDays(now, 1));
  const day = isoDate(r.at);
  let dayText = r.at.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  if (day === today) dayText = 'Today';
  else if (day === tomorrow) dayText = 'Tomorrow';
  if (!r.timed) return dayText;
  const clock = r.at.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !h24,
  });
  return `${dayText} · ${clock}`;
}

/** Glass sheet laid over the dashboard's left column: add a reminder and manage upcoming ones. */
export const Reminders: React.FC<RemindersProps> = ({
  upcoming,
  now,
  h24,
  onAdd,
  onRemove,
  onClose,
}) => {
  const [slot] = useState(() => defaultSlot(now));
  const [text, setText] = useState('');
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const textRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    textRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);

  // The shell blurs a focused field on Escape; this runs alongside it and closes the sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const today = isoDate(now);
  const tomorrow = isoDate(shiftDays(now, 1));
  let choice: DayChoice = 'custom';
  if (date === today) choice = 'today';
  else if (date === tomorrow) choice = 'tomorrow';

  const trimmed = text.trim();
  const when = date && time ? new Date(`${date}T${time}`) : null;
  const inPast = when !== null && when.getTime() < now.getTime() - 60000;
  const canAdd = trimmed.length > 0 && when !== null && !Number.isNaN(when.getTime()) && !inPast;

  const submit = () => {
    if (!canAdd) return;
    onAdd(date, trimmed, time);
    setText('');
    textRef.current?.focus({ preventScroll: true });
  };

  const onFieldKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };

  return (
    <section className="au-card au-rm" role="dialog" aria-modal="true" aria-label="Reminders">
      <header className="au-rm-h">
        <div className="au-eyebrow">
          <Ic n="bell" />
          <span>New reminder</span>
        </div>
        <button type="button" className="au-rm-x" aria-label="Close reminders" onClick={onClose}>
          <Ic n="x" />
        </button>
      </header>
      <div className="au-rm-top">
        <input
          ref={textRef}
          className="au-rm-text"
          value={text}
          maxLength={120}
          placeholder="Remind me to…"
          aria-label="Reminder text"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onFieldKey}
        />
        <button
          type="button"
          className="au-pill accent au-rm-add"
          disabled={!canAdd}
          onClick={submit}
          title={inPast ? 'Pick a time in the future' : undefined}
        >
          <Ic n="plus" />
          Add
        </button>
      </div>

      <div className="au-rm-when">
        <Seg
          value={choice}
          label="Day"
          options={DAY_OPTIONS}
          onChange={(next) => {
            setDate(next === 'tomorrow' ? tomorrow : today);
            textRef.current?.focus({ preventScroll: true });
          }}
        />
        <input
          type="date"
          className="au-rm-in"
          value={date}
          min={today}
          aria-label="Reminder date"
          onChange={(e) => setDate(e.target.value)}
          onKeyDown={onFieldKey}
        />
        <input
          type="time"
          className={`au-rm-in t${inPast ? ' bad' : ''}`}
          value={time}
          aria-label="Reminder time"
          onChange={(e) => setTime(e.target.value)}
          onKeyDown={onFieldKey}
        />
      </div>

      <div className="au-eyebrow au-rm-sub">
        <span>Upcoming</span>
        {upcoming.length > 0 && <b>{upcoming.length}</b>}
      </div>
      <ul className="au-rm-list au-scroll">
        {upcoming.length === 0 && <li className="au-rm-empty">Nothing scheduled yet</li>}
        {upcoming.map((r) => (
          <li key={r.id} className="au-rm-row">
            <div className="tx">
              <b>{r.text}</b>
              <small>{whenLabel(r, now, h24)}</small>
            </div>
            <button
              type="button"
              className="au-rm-del"
              aria-label={`Delete reminder ${r.text}`}
              onClick={() => onRemove(r.id)}
            >
              <Ic n="trash" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
