import { Calculator, Calendar as CalendarIcon, Search, Sun, Volume2 } from 'lucide-react';
import type React from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { setReminders } from '../services/hostBridge';
import { CALENDAR_STORAGE_KEY, type CalendarEvent, readStoredCalendarEvents } from './CalendarCard';

export interface CommandPaletteItem {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  run: () => void;
  keywords?: string[];
  /** Listed only once the user types: keeps hundreds of apps out of the opening view. */
  searchOnly?: boolean;
  /** Interrupts the user (lock, sleep): never the first hit for a loose match. */
  sensitive?: boolean;
}

/** Rows rendered at once; ranking puts the best matches first, so the rest is never needed. */
const MAX_RESULTS = 40;

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: CommandPaletteItem[];
  onVolumeChange?: (val: number) => void;
  onBrightnessChange?: (val: number) => void;
  initialQuery?: string;
}

type CalculationResult = { ok: true; value: number } | { ok: false };

const CALC_TOKEN = /\s*(\d+\.?\d*|\.\d+|\*\*|[-+*/%^()])/y;

/**
 * Evaluates + - * / % ^ (or **) and parentheses over decimals with a small recursive-descent
 * parser (no `Function`/eval). Syntax errors and non-finite results return `{ ok: false }`.
 */
function evaluateCalculation(expr: string): CalculationResult {
  if (expr.length > 200) return { ok: false };
  const tokens: string[] = [];
  CALC_TOKEN.lastIndex = 0;
  while (CALC_TOKEN.lastIndex < expr.length) {
    const m = CALC_TOKEN.exec(expr);
    if (!m) {
      // Trailing whitespace is fine; anything else is not a calculation.
      if (expr.slice(CALC_TOKEN.lastIndex).trim() !== '') return { ok: false };
      break;
    }
    tokens.push(m[1] === '^' ? '**' : m[1]);
  }
  let pos = 0;
  const fail = Symbol('syntax');
  const peek = () => tokens[pos];

  const atom = (): number => {
    const t = tokens[pos++];
    if (t === '(') {
      const v = sum();
      if (tokens[pos++] !== ')') throw fail;
      return v;
    }
    if (t === undefined || !/^[\d.]/.test(t)) throw fail;
    return Number(t);
  };
  const unary = (): number => {
    if (peek() === '-') {
      pos++;
      return -unary();
    }
    if (peek() === '+') {
      pos++;
      return unary();
    }
    const base = atom();
    if (peek() === '**') {
      pos++;
      return base ** unary();
    }
    return base;
  };
  const product = (): number => {
    let v = unary();
    for (let op = peek(); op === '*' || op === '/' || op === '%'; op = peek()) {
      pos++;
      const r = unary();
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  };
  const sum = (): number => {
    let v = product();
    for (let op = peek(); op === '+' || op === '-'; op = peek()) {
      pos++;
      const r = product();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };

  try {
    const raw = sum();
    if (pos !== tokens.length) return { ok: false };
    // Trim binary float noise (0.1 + 0.2 = 0.30000000000000004).
    const result = Number(raw.toPrecision(12));
    return Number.isFinite(result) ? { ok: true, value: result } : { ok: false };
  } catch (error) {
    // Incomplete input while typing is expected; the caller falls back to normal search.
    if (error === fail) return { ok: false };
    throw error;
  }
}

/** Lower is better; null means no match. */
function rankText(text: string, q: string): number | null {
  const lower = text.toLowerCase();
  if (lower === q) return 0;
  if (lower.startsWith(q)) return 1;
  if (lower.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(q))) return 2;
  return lower.includes(q) ? 3 : null;
}

export function filterPaletteCommands(
  commands: CommandPaletteItem[],
  query: string,
): CommandPaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return commands.filter((cmd) => !cmd.searchOnly);
  const ranked: Array<{ cmd: CommandPaletteItem; rank: number }> = [];
  for (const cmd of commands) {
    const ranks = [cmd.label, ...(cmd.keywords ?? [])]
      .map((text) => rankText(text, q))
      .filter((rank) => rank !== null);
    let rank = ranks.length > 0 ? Math.min(...ranks) : null;
    if (rank === null && cmd.hint.toLowerCase().includes(q)) rank = 4;
    if (rank === null) continue;
    // One or two typed letters plus Enter must not put the PC to sleep.
    ranked.push({ cmd, rank: cmd.sensitive && q.length < 3 ? rank + 10 : rank });
  }
  // Array.sort is stable, so equal ranks keep the order the app listed them in.
  return ranked
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_RESULTS)
    .map(({ cmd }) => cmd);
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  commands,
  onVolumeChange,
  onBrightnessChange,
  initialQuery = '',
}) => {
  const [query, setQuery] = useState<string>(initialQuery);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  // Return focus to whatever opened the palette once it closes.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setSelectedIndex(0);
    }
  }, [open, initialQuery]);

  const matches = useMemo(() => {
    const dynamicCommands: CommandPaletteItem[] = [];
    const trimmed = query.trim();

    // 1. Math calculation (= 120 * 1.08)
    if (trimmed.startsWith('=')) {
      const expr = trimmed.slice(1).trim();
      const calc: CalculationResult = expr.length > 0 ? evaluateCalculation(expr) : { ok: false };
      if (calc.ok) {
        const result = calc.value;
        dynamicCommands.push({
          id: 'calc:result',
          label: `${expr} = ${result}`,
          hint: 'Copy Calculation',
          icon: <Calculator className="w-3.5 h-3.5 text-amber-400" />,
          run: () => {
            void navigator.clipboard.writeText(String(result)).catch((error: unknown) => {
              console.error('Failed to copy calculation result:', error);
            });
          },
        });
      }
    }

    // 2. Volume command (vol 75, volume 50)
    const volMatch = trimmed.match(/^(?:vol|volume)\s+(\d{1,3})$/i);
    if (volMatch && onVolumeChange) {
      const targetVol = Math.max(0, Math.min(100, parseInt(volMatch[1], 10)));
      dynamicCommands.push({
        id: 'action:set-vol',
        label: `Set Volume to ${targetVol}%`,
        hint: 'Audio',
        icon: <Volume2 className="w-3.5 h-3.5 text-sky-400" />,
        run: () => {
          onVolumeChange(targetVol);
        },
      });
    }

    // 3. Brightness command (bri 80, brightness 60)
    const briMatch = trimmed.match(/^(?:bri|brightness)\s+(\d{1,3})$/i);
    if (briMatch && onBrightnessChange) {
      const targetBri = Math.max(0, Math.min(100, parseInt(briMatch[1], 10)));
      dynamicCommands.push({
        id: 'action:set-bri',
        label: `Set Brightness to ${targetBri}%`,
        hint: 'Display',
        icon: <Sun className="w-3.5 h-3.5 text-yellow-400" />,
        run: () => {
          onBrightnessChange(targetBri);
        },
      });
    }

    // 4. Quick reminder (remind Take a stretch, reminder Check email)
    const remindMatch = trimmed.match(/^(?:remind|reminder)\s+(.+)$/i);
    if (remindMatch && remindMatch[1].trim().length > 0) {
      const reminderText = remindMatch[1].trim();
      dynamicCommands.push({
        id: 'action:add-reminder',
        label: `Add Reminder: "${reminderText}"`,
        hint: 'Calendar',
        icon: <CalendarIcon className="w-3.5 h-3.5 text-emerald-400" />,
        run: () => {
          const now = new Date();
          const nextHour = new Date(now.getTime() + 60 * 60 * 1000);
          const hh = String(nextHour.getHours()).padStart(2, '0');
          const mm = String(nextHour.getMinutes()).padStart(2, '0');
          const yyyy = nextHour.getFullYear();
          const mon = String(nextHour.getMonth() + 1).padStart(2, '0');
          const dd = String(nextHour.getDate()).padStart(2, '0');
          const newReminder: CalendarEvent = {
            id: `rem_${Date.now()}`,
            text: reminderText,
            date: `${yyyy}-${mon}-${dd}`,
            time: `${hh}:${mm}`,
          };
          const updated = [...readStoredCalendarEvents(), newReminder];
          try {
            window.localStorage.setItem(CALENDAR_STORAGE_KEY, JSON.stringify(updated));
          } catch (error) {
            console.warn('Failed to store reminder locally; host copy still schedules it:', error);
          }
          window.dispatchEvent(new CustomEvent('calendar-events-updated', { detail: updated }));
          void setReminders(updated).catch((error: unknown) => {
            console.error('Failed to schedule reminder on host:', error);
          });
        },
      });
    }

    if (dynamicCommands.length > 0) {
      return dynamicCommands;
    }

    return filterPaletteCommands(commands, query);
  }, [commands, query, onVolumeChange, onBrightnessChange]);

  // The command list can shrink under the cursor (host refreshes `commands`), so clamp.
  const activeIndex = matches.length === 0 ? 0 : Math.min(selectedIndex, matches.length - 1);

  // Keep the keyboard-highlighted row visible inside the scrollable list.
  useEffect(() => {
    const list = listRef.current;
    if (!open || !list) return;
    const row = list.children[activeIndex];
    if (row instanceof HTMLElement) {
      row.scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-[70] flex items-start justify-center pt-12 px-4 bg-[#0b0b12]/55 backdrop-blur-[3px] pointer-events-auto"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-[520px] rounded-2xl overflow-hidden pointer-events-auto"
        style={{
          background: 'var(--theme-bg)',
          border: '1px solid var(--theme-border)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          // The input is the only tab stop; keep focus inside the modal.
          if (e.key === 'Tab') e.preventDefault();
        }}
      >
        <div
          className="flex items-center gap-2 px-3 py-2"
          style={{ borderBottom: '1px solid var(--theme-border)' }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--theme-accent)' }} />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-label="Search commands"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={matches.length > 0 ? `${listId}-${activeIndex}` : undefined}
            value={query}
            placeholder="Search apps, tabs, styles and actions…"
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex(matches.length === 0 ? 0 : (activeIndex + 1) % matches.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex(
                  matches.length === 0 ? 0 : (activeIndex - 1 + matches.length) % matches.length,
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const cmd = matches[activeIndex];
                if (cmd) {
                  onClose();
                  cmd.run();
                }
              }
            }}
            className="flex-1 bg-transparent text-xs focus:outline-none pointer-events-auto"
            style={{ color: 'var(--theme-text-primary)' }}
          />
          <span
            className="px-1.5 py-0.5 rounded-md text-[11px] font-mono shrink-0"
            style={{ background: 'var(--theme-track)', color: 'var(--theme-text-secondary)' }}
          >
            Esc
          </span>
        </div>

        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Commands"
          className="max-h-[230px] overflow-y-auto py-1"
        >
          {matches.length === 0 ? (
            <div className="px-3 py-3 text-[11px]" style={{ color: 'var(--theme-text-secondary)' }}>
              Nothing matches “{query.trim()}”
            </div>
          ) : (
            matches.map((command, index) => {
              const highlighted = index === activeIndex;
              return (
                <div
                  key={command.id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={highlighted}
                  tabIndex={-1}
                  onMouseMove={() => {
                    if (!highlighted) setSelectedIndex(index);
                  }}
                  onClick={() => {
                    onClose();
                    command.run();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-[11px] transition-colors duration-150 pointer-events-auto cursor-pointer outline-none"
                  style={{
                    background: highlighted ? 'var(--theme-track)' : 'transparent',
                    color: 'var(--theme-text-primary)',
                  }}
                >
                  <span
                    className="shrink-0"
                    style={{
                      color: highlighted ? 'var(--theme-accent)' : 'var(--theme-text-secondary)',
                    }}
                  >
                    {command.icon}
                  </span>
                  <span className="flex-1 truncate">{command.label}</span>
                  <span
                    className="text-[11px] font-mono shrink-0"
                    style={{ color: 'var(--theme-text-secondary)' }}
                  >
                    {command.hint}
                  </span>
                </div>
              );
            })
          )}
        </div>
        <div
          className="flex items-center justify-between gap-3 px-3 py-1.5 text-[11px]"
          style={{
            borderTop: '1px solid var(--theme-border)',
            color: 'var(--theme-text-secondary)',
          }}
        >
          <span className="truncate">
            Also try <code className="font-mono">= 120 * 1.08</code>,{' '}
            <code className="font-mono">vol 40</code> or{' '}
            <code className="font-mono">remind call mom</code>
          </span>
          <span className="font-mono shrink-0">↑↓ move · Enter run</span>
        </div>
      </div>
    </div>
  );
};
