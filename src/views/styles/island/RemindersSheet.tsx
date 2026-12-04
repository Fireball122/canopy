import { useMemo, useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { useReminders } from '../useReminders';
import { isoDay } from './calendar';
import { useIsland } from './context';
import { Icon } from './icons';
import { reportOk } from './notices';
import { Sheet } from './Sheet';

const PRESETS = [
  ['9 AM', '09:00'],
  ['12 PM', '12:00'],
  ['3 PM', '15:00'],
  ['6 PM', '18:00'],
  ['8 PM', '20:00'],
] as const;
const WEEK_MON = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEK_SUN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function showTime(hhmm: string | undefined, format: '12h' | '24h'): string {
  const [h, m] = (hhmm ?? '09:00').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm ?? '';
  if (format === '24h') return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

interface Props {
  onClose: () => void;
  /** day shown first (ISO), defaults to today */
  initialDay?: string;
}

/** Month grid + reminders for a day; add/delete write the same store the classic calendar uses. */
export const RemindersSheet = ({ onClose, initialDay }: Props) => {
  const { settings } = useSettings();
  const { notify, data } = useIsland();
  const { reminders, add, remove } = useReminders();
  const today = isoDay(data.currentTime);
  const [selected, setSelected] = useState(initialDay ?? today);
  const [view, setView] = useState(() => {
    const [y, m] = (initialDay ?? today).split('-').map(Number);
    return new Date(y, m - 1, 1);
  });
  const [text, setText] = useState('');
  const [time, setTime] = useState('09:00');
  const firstDay = settings.calendarFirstDay === 'sunday' ? 0 : 1;

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of reminders) map.set(r.date, (map.get(r.date) ?? 0) + 1);
    return map;
  }, [reminders]);

  const cells = useMemo(() => {
    const lead = (view.getDay() - firstDay + 7) % 7;
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(view.getFullYear(), view.getMonth(), 1 - lead + i);
      return { d, iso: isoDay(d), inMonth: d.getMonth() === view.getMonth() };
    });
  }, [view, firstDay]);

  const day = useMemo(
    () =>
      reminders
        .filter((r) => r.date === selected)
        .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')),
    [reminders, selected],
  );

  const [sy, sm, sd] = selected.split('-').map(Number);
  const selectedLabel = new Date(sy, sm - 1, sd).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const submit = () => {
    const clean = text.trim();
    if (!clean) return;
    add(selected, clean, time);
    setText('');
    reportOk(
      notify,
      'Reminder added',
      `${clean} · ${showTime(time, settings.clockFormat)}`,
      'Calendar',
      'bell',
    );
  };

  const shift = (months: number) =>
    setView((v) => new Date(v.getFullYear(), v.getMonth() + months, 1));

  return (
    <Sheet title="Calendar & reminders" icon="calendar" onClose={onClose} width={640}>
      <div className="rem">
        <div className="rem-cal">
          <div className="rem-nav">
            <button type="button" aria-label="Previous month" onClick={() => shift(-1)}>
              <Icon name="chevl" size={14} />
            </button>
            <b>{view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
            <button type="button" aria-label="Next month" onClick={() => shift(1)}>
              <Icon name="chevr" size={14} />
            </button>
          </div>
          <div className="rem-grid">
            {(firstDay === 1 ? WEEK_MON : WEEK_SUN).map((w, i) => (
              <small key={i}>{w}</small>
            ))}
            {cells.map(({ d, iso, inMonth }) => {
              const n = counts.get(iso) ?? 0;
              return (
                <button
                  type="button"
                  key={iso}
                  className={`${inMonth ? '' : 'out'}${iso === today ? ' today' : ''}${iso === selected ? ' sel' : ''}${n > 0 ? ' has' : ''}`}
                  aria-label={`${d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}${n > 0 ? `, ${n} reminder${n > 1 ? 's' : ''}` : ''}`}
                  aria-pressed={iso === selected}
                  onClick={() => setSelected(iso)}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="tchip"
            onClick={() => {
              setSelected(today);
              const [y, m] = today.split('-').map(Number);
              setView(new Date(y, m - 1, 1));
            }}
          >
            Today
          </button>
        </div>
        <div className="rem-day">
          <div className="rem-hd">
            <b>{selectedLabel}</b>
            <span>
              {day.length} {day.length === 1 ? 'reminder' : 'reminders'}
            </span>
          </div>
          <ul className="rem-list">
            {day.length === 0 ? (
              <li className="rem-empty">Nothing scheduled</li>
            ) : (
              day.map((r) => (
                <li key={r.id}>
                  <time>{showTime(r.time, settings.clockFormat)}</time>
                  <span>{r.text}</span>
                  <button
                    type="button"
                    aria-label={`Delete reminder ${r.text}`}
                    onClick={() => remove(r.id)}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </li>
              ))
            )}
          </ul>
          <form
            className="rem-add"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="rem-row">
              <input
                className="fld"
                value={text}
                maxLength={120}
                placeholder="New reminder…"
                aria-label="Reminder text"
                data-autofocus
                onChange={(e) => setText(e.target.value)}
              />
              <input
                className="fld time"
                type="time"
                value={time}
                aria-label="Reminder time"
                onChange={(e) => setTime(e.target.value)}
              />
              <button type="submit" className="tchip pri" disabled={!text.trim()}>
                <Icon name="plus" size={13} />
                Add
              </button>
            </div>
            <div className="rem-presets">
              {PRESETS.map(([label, value]) => (
                <button
                  type="button"
                  key={value}
                  className={time === value ? 'on' : undefined}
                  aria-pressed={time === value}
                  onClick={() => setTime(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </form>
        </div>
      </div>
    </Sheet>
  );
};
