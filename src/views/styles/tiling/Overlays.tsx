import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useReminders } from '../useReminders';
import { type CmdItem, PALETTE_PICKS } from './commands';
import { QUIPS } from './panes/Settings';
import type { PowerItem } from './power';
import { isoDate, parseRemind, type RemindDraft, relDay, remindKey } from './remind';
import { Meter } from './ui';
import { fuzzy, pad } from './util';

/* ── command palette ── */
interface Hit extends CmdItem {
  idx: number[];
  score: number;
}

function rank(items: CmdItem[], query: string): Hit[] {
  const q = query.trim();
  if (!q) {
    return PALETTE_PICKS.map((p) => items.find((x) => !x.hidden && x.label.startsWith(p)))
      .filter((x): x is CmdItem => x !== undefined)
      .map((x) => ({ ...x, idx: [], score: 0 }));
  }
  const res: Hit[] = [];
  for (const x of items) {
    if (x.hidden && q !== 'q' && q !== 'wq') continue;
    const f = fuzzy(q, x.label);
    if (f) {
      res.push({
        ...x,
        idx: f.idx,
        score: f.score + (x.kind === 'app' || x.kind === 'act' ? 0.2 : 0),
      });
      continue;
    }
    const g = fuzzy(q, `${x.kw ?? ''} ${x.kind}`);
    if (g) res.push({ ...x, idx: [], score: g.score - 6 });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, 40);
}

const Highlighted: React.FC<{ label: string; idx: number[] }> = ({ label, idx }) => {
  const set = new Set(idx);
  return (
    <>
      {[...label].map((ch, j) => (
        <span key={j}>{set.has(j) ? <em>{ch}</em> : ch}</span>
      ))}
    </>
  );
};

export const Palette: React.FC<{
  items: CmdItem[];
  prefill: string;
  now: Date;
  onRemind: (draft: RemindDraft) => void;
  onClose: () => void;
}> = ({ items, prefill, now, onRemind, onClose }) => {
  const [query, setQuery] = useState(prefill);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const quip = useMemo(() => QUIPS[Math.floor(Math.random() * QUIPS.length)], []);
  const hits = useMemo(() => {
    const found = rank(items, query);
    const draft = parseRemind(query, now);
    if (!draft) return found;
    const quick: Hit = {
      kind: 'act',
      label: `remind: ${draft.text}`,
      hint: `${relDay(draft.date, now)} ${draft.time}`,
      idx: [],
      score: 99,
      run: () => onRemind(draft),
    };
    return [quick, ...found];
  }, [items, query, now, onRemind]);
  const total = items.filter((x) => !x.hidden).length;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll the selected row into view when the selection moves
  useEffect(() => {
    listRef.current?.querySelector('.pr-row.sel')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const run = (i: number) => {
    const hit = hits[i];
    if (!hit) return;
    onClose();
    hit.run();
  };
  const move = (d: number) => setSel((s) => Math.max(0, Math.min(hits.length - 1, s + d)));

  return (
    <div
      className="ov"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="box" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="pin">
          <span className="pr">:</span>
          <input
            ref={inputRef}
            aria-label="Command"
            placeholder="launch · wallpaper · theme · remind <text> [HH:MM] · go to…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
                e.preventDefault();
                move(1);
              } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
                e.preventDefault();
                move(-1);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                run(sel);
              } else if (e.key === 'Tab') {
                e.preventDefault();
                setSel((s) => (s + 1) % Math.max(1, hits.length));
              }
            }}
          />
          <span className="cnt">
            {hits.length} / {total}
          </span>
        </div>
        <div className="pres" ref={listRef}>
          {hits.length === 0 ? (
            <div className="empty">no results — capi shrugs 🍄</div>
          ) : (
            hits.map((r, i) => (
              <button
                key={`${r.kind}-${r.label}-${r.hint ?? ''}-${r.sw ?? ''}`}
                type="button"
                tabIndex={-1}
                data-kind={r.kind}
                className={`pr-row${i === sel ? ' sel' : ''}`}
                onClick={() => run(i)}
                onMouseMove={() => i !== sel && setSel(i)}
              >
                <span className="kd">{r.kind}</span>
                {r.sw ? <span className="sw" style={{ background: r.sw }} /> : null}
                <span className="lb">
                  <Highlighted label={r.label} idx={r.idx} />
                </span>
                <span className="ht">{r.hint ?? ''}</span>
              </button>
            ))
          )}
        </div>
        <div className="pfoot">
          <span>
            <span className="k">↑↓</span> select
          </span>
          <span>
            <span className="k">⏎</span> run
          </span>
          <span>
            <span className="k">esc</span> close
          </span>
          <span className="cq">{quip}</span>
        </div>
      </div>
    </div>
  );
};

/* ── keybinding sheet ── */
const HELP: { title: string; rows: [string, string][] }[] = [
  {
    title: 'navigate',
    rows: [
      ['focus tile', 'h j k l / ←↓↑→'],
      ['next tile', 'tab'],
      ['swap tiles', '⇧ + hjkl'],
      ['zoom tile', '⏎'],
      ['unzoom', 'esc'],
      ['workspace', '1 – 9 · 0 terminal'],
    ],
  },
  {
    title: 'inside a zoomed tile',
    rows: [
      ['move cursor', 'h j k l'],
      ['activate / toggle', '⏎'],
      ['adjust slider / segment', '← →'],
      ['search apps', '/'],
    ],
  },
  {
    title: 'system',
    rows: [
      ['command palette', ': or ^K'],
      ['play / pause', 'space'],
      ['next / prev', 'n / p'],
      ['seek ±5s', ', / .'],
      ['volume', '- / ='],
      ['mute / mute mic', 'm / ⇧M'],
      ['quick launch', 'F1 – F6'],
      ['cycle theme / accent', 't / a'],
      ['new reminder', 'r'],
      ['quick reminder', ':remind text 17:30'],
      ['retract panel', '`'],
    ],
  },
];

export const Help: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div
    className="ov help"
    role="presentation"
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div className="box" role="dialog" aria-modal="true" aria-label="Keybindings">
      <div className="pin">
        <span className="pr">?</span>
        <span style={{ flex: 1 }}>keybindings</span>
        <span className="k">esc</span>
      </div>
      <div className="hgrid">
        {HELP.map((s) => (
          <div key={s.title}>
            <h4>{s.title}</h4>
            {s.rows.map(([a, b]) => (
              <div key={a} className="hr2">
                <span>{a}</span>
                <span className="k">{b}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  </div>
);

/* ── reminders: add form + upcoming list ── */
export const RemindOverlay: React.FC<{
  now: Date;
  date: string;
  onClose: () => void;
  onAdded: (draft: RemindDraft) => void;
}> = ({ now, date: initialDate, onClose, onAdded }) => {
  const { reminders, add, remove } = useReminders();
  const [text, setText] = useState('');
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(() => {
    if (initialDate !== isoDate(now)) return '09:00';
    const next = now.getHours() + 1;
    return next > 23 ? '23:59' : `${pad(next)}:00`;
  });
  const textRef = useRef<HTMLInputElement | null>(null);
  const nowKey = `${isoDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

  useEffect(() => {
    textRef.current?.focus();
  }, []);

  const sorted = useMemo(() => {
    const up = reminders.filter((r) => remindKey(r) >= nowKey);
    const past = reminders.filter((r) => remindKey(r) < nowKey);
    up.sort((a, b) => remindKey(a).localeCompare(remindKey(b)));
    past.sort((a, b) => remindKey(b).localeCompare(remindKey(a)));
    return { up, past };
  }, [reminders, nowKey]);

  const submit = () => {
    const clean = text.trim();
    if (!clean || !date) {
      textRef.current?.focus();
      return;
    }
    const draft = { text: clean, date, time: time || '09:00' };
    add(draft.date, draft.text, draft.time);
    onAdded(draft);
    setText('');
    textRef.current?.focus();
  };
  const row = (r: (typeof reminders)[number], past: boolean) => (
    <div key={r.id} className={`rm-row${past ? ' past' : ''}`}>
      <span className="rd">{relDay(r.date, now)}</span>
      <span className="rt">{r.time || '09:00'}</span>
      <span className="rx">{r.text}</span>
      <button
        type="button"
        className="kb"
        tabIndex={-1}
        aria-label={`Delete reminder ${r.text}`}
        onClick={() => remove(r.id)}
      >
        ✗
      </button>
    </div>
  );

  return (
    <div
      className="ov remind"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="box" role="dialog" aria-modal="true" aria-label="Reminders">
        <div className="pin">
          <span className="pr">+</span>
          <span style={{ flex: 1 }}>new reminder</span>
          <span className="cnt">{sorted.up.length} upcoming</span>
          <button type="button" className="kb" tabIndex={-1} onClick={onClose}>
            <span className="k">esc</span> close
          </button>
        </div>
        <form
          className="rm-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="srch rm-text">
            <span className="pr">❯</span>
            <input
              ref={textRef}
              aria-label="Reminder text"
              placeholder="what should i remind you about?"
              value={text}
              onChange={(e) => setText(e.currentTarget.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <label className="rm-f">
            <span>date</span>
            <input
              type="date"
              aria-label="Reminder date"
              value={date}
              onChange={(e) => setDate(e.currentTarget.value)}
            />
          </label>
          <label className="rm-f">
            <span>time</span>
            <input
              type="time"
              aria-label="Reminder time"
              value={time}
              onChange={(e) => setTime(e.currentTarget.value)}
            />
          </label>
          <button type="submit" className="kb primary" tabIndex={-1} title="add reminder (enter)">
            + add
          </button>
        </form>
        <div className="rm-list">
          {reminders.length === 0 ? (
            <div className="empty">nothing scheduled — type above and press ⏎</div>
          ) : (
            <>
              {sorted.up.map((r) => row(r, false))}
              {sorted.past.length > 0 ? <div className="rm-sep">past</div> : null}
              {sorted.past.map((r) => row(r, true))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ── power confirmation ── */
export const PowerModal: React.FC<{
  item: PowerItem;
  left: number;
  total: number;
  onCancel: () => void;
  onNow: () => void;
}> = ({ item, left, total, onCancel, onNow }) => (
  <div className="ov modal" role="presentation">
    <div className="box" role="alertdialog" aria-modal="true" aria-label={item.label}>
      <h3>{item.label.toUpperCase()}</h3>
      <p>
        {item.delay
          ? `${item.desc} in ${Math.ceil(left)}s — esc to abort`
          : `${item.desc} — esc to abort`}
      </p>
      <Meter pct={(left / total) * 100} color="var(--red)" />
      <div className="btns">
        <button type="button" className="kb" tabIndex={-1} onClick={onCancel}>
          <span className="k">esc</span> cancel
        </button>
        <button type="button" className="kb primary" tabIndex={-1} onClick={onNow}>
          <span className="k">⏎</span> now
        </button>
      </div>
    </div>
  </div>
);

/* ── toasts ── */
export interface ToastItem {
  id: number;
  text: string;
  icon: string;
}

export const Toasts: React.FC<{ items: ToastItem[] }> = ({ items }) => (
  <div className="tl-toasts" aria-live="polite">
    {items.map((t) => (
      <div key={t.id} className="toast">
        <b>{t.icon}</b>
        {t.text}
      </div>
    ))}
  </div>
);
