import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '../../../context/SettingsContext';
import { useReminders } from '../useReminders';
import { formatEventTime, isoDate } from './calendar-events';
import { Icon } from './icons';

const POP_W = 276;
const EDGE = 8;
const HEADER_H = 48;

const pad = (n: number): string => String(n).padStart(2, '0');

function shiftDays(base: Date, days: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return isoDate(d);
}

function parseDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayLabel(iso: string, today: string, tomorrow: string): string {
  if (iso === today) return 'Today';
  if (iso === tomorrow) return 'Tomorrow';
  return parseDate(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** Sensible starting point: the next full hour today, or 09:00 tomorrow late in the evening. */
function initialSlot(now: Date): { date: string; time: string } {
  if (now.getHours() >= 22) return { date: shiftDays(now, 1), time: '09:00' };
  return { date: isoDate(now), time: `${pad(now.getHours() + 1)}:00` };
}

interface Pos {
  left: number;
  top: number;
}

function RemindersPopover({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const { settings } = useSettings();
  const { reminders, add, remove } = useReminders();
  const popRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const [slot, setSlot] = useState(() => initialSlot(new Date()));
  const [text, setText] = useState('');
  const panel = anchor.closest<HTMLElement>('.panel');

  const now = new Date();
  const today = isoDate(now);
  const tomorrow = shiftDays(now, 1);
  const nowTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const past = slot.date < today || (slot.date === today && slot.time <= nowTime);
  const canAdd = text.trim().length > 0 && slot.time !== '' && slot.date !== '' && !past;
  const twelve = settings.clockFormat === '12h';

  const upcoming = useMemo(
    () =>
      reminders
        .filter((r) => r.date > today || (r.date === today && (r.time ?? '23:59') >= nowTime))
        .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`)),
    [reminders, today, nowTime],
  );

  // Seat the popover under (or above) the trigger, inside the panel, once its height is known.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-seat when the list height changes
  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!pop || !panel) return;
    const panelRect = panel.getBoundingClientRect();
    const k = panelRect.width / panel.offsetWidth || 1;
    const a = anchor.getBoundingClientRect();
    const h = pop.offsetHeight;
    const aTop = (a.top - panelRect.top) / k;
    const aBottom = (a.bottom - panelRect.top) / k;
    const aLeft = (a.left - panelRect.left) / k;
    const aRight = (a.right - panelRect.left) / k;
    const maxLeft = panel.offsetWidth - POP_W - EDGE;
    const maxTop = panel.offsetHeight - h - EDGE;
    const clampLeft = (x: number) => Math.max(EDGE, Math.min(x, maxLeft));
    const clampTop = (y: number) => Math.max(HEADER_H, Math.min(y, maxTop));
    // Prefer below the trigger, then above; when neither fits, sit beside it so it never covers it.
    if (aBottom + 6 <= maxTop) {
      setPos({ left: clampLeft(aRight - POP_W), top: aBottom + 6 });
    } else if (aTop - 6 - h >= HEADER_H) {
      setPos({ left: clampLeft(aRight - POP_W), top: aTop - 6 - h });
    } else {
      const beside = aLeft - 6 - POP_W >= EDGE ? aLeft - 6 - POP_W : aRight + 6;
      setPos({ left: clampLeft(beside), top: clampTop(aTop - 24) });
    }
  }, [anchor, panel, upcoming.length]);

  useEffect(() => {
    textRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      onClose();
      anchor.focus();
    };
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (popRef.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [anchor, onClose]);

  const submit = () => {
    if (!canAdd) return;
    add(slot.date, text.trim(), slot.time);
    setText('');
    textRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      submit();
    }
  };

  if (!panel) return null;

  return createPortal(
    <div
      ref={popRef}
      className="rem-pop"
      role="dialog"
      aria-label="Reminders"
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        visibility: pos ? 'visible' : 'hidden',
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={onKeyDown}
    >
      <div className="rem-h">
        <Icon name="clock" />
        <span>New reminder</span>
        <button type="button" className="rb" aria-label="Close" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      <input
        ref={textRef}
        className="inp"
        type="text"
        value={text}
        maxLength={120}
        placeholder="Remind me to…"
        aria-label="Reminder text"
        onChange={(event) => setText(event.target.value)}
      />
      <div className="rem-row">
        <button
          type="button"
          className={slot.date === today ? 'chip ac' : 'chip'}
          onClick={() => setSlot((s) => ({ ...s, date: today }))}
        >
          Today
        </button>
        <button
          type="button"
          className={slot.date === tomorrow ? 'chip ac' : 'chip'}
          onClick={() => setSlot((s) => ({ ...s, date: tomorrow }))}
        >
          Tomorrow
        </button>
        <input
          className="inp rem-date"
          type="date"
          value={slot.date}
          min={today}
          aria-label="Date"
          onChange={(event) => setSlot((s) => ({ ...s, date: event.target.value }))}
        />
      </div>
      <div className="rem-row">
        <input
          className={past ? 'inp rem-time bad' : 'inp rem-time'}
          type="time"
          value={slot.time}
          aria-label="Time"
          aria-invalid={past}
          title={past ? 'That time has already passed' : undefined}
          onChange={(event) => setSlot((s) => ({ ...s, time: event.target.value }))}
        />
        <span className="rem-spacer" />
        <button type="button" className="btn pri" disabled={!canAdd} onClick={submit}>
          <Icon name="plus" />
          <span>Add</span>
        </button>
      </div>
      <div className="rem-sep">Upcoming</div>
      {upcoming.length === 0 ? (
        <div className="rem-empty">Nothing scheduled yet</div>
      ) : (
        <ul className="rem-list">
          {upcoming.map((r) => (
            <li key={r.id}>
              <i />
              <div>
                <b>{r.text}</b>
                <small>
                  {dayLabel(r.date, today, tomorrow)} · {formatEventTime(r.time, twelve)}
                </small>
              </div>
              <button
                type="button"
                className="rb"
                aria-label={`Delete reminder ${r.text}`}
                onClick={() => remove(r.id)}
              >
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>,
    panel,
  );
}

/** A button that opens the reminder popover anchored to itself. */
export function ReminderTrigger({
  className,
  label = 'Add reminder',
  children,
}: {
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={className}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        onClick={() => setAnchor((current) => (current ? null : ref.current))}
      >
        {children}
      </button>
      {anchor ? <RemindersPopover anchor={anchor} onClose={() => setAnchor(null)} /> : null}
    </>
  );
}
