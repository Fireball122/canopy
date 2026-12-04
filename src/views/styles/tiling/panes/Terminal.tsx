import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { runTerminalCommand } from '../../../../services/hostBridge';
import { useData } from '../context';
import { useVisible } from './shared';

interface Entry {
  id: number;
  command: string;
  output: string;
  isError: boolean;
  pending: boolean;
}

const ESC = String.fromCharCode(27);
const ANSI_VARS: Record<string, string> = {
  '31': 'var(--red)',
  '32': 'var(--green)',
  '33': 'var(--yellow)',
  '34': 'var(--blue)',
  '35': 'var(--mauve)',
  '36': 'var(--teal)',
  '37': 'var(--text)',
};

/** Renders SGR colour codes (`ESC[32m … ESC[0m`) with the palette's own colours. */
function ansi(text: string): React.ReactNode {
  const src = text.replaceAll('\\u001b', ESC).replaceAll('\\x1b', ESC);
  if (!src.includes(ESC)) return text;
  let color: string | undefined;
  return src.split(new RegExp(`(${ESC}\\[\\d+m)`, 'g')).map((part, i) => {
    if (part.startsWith(`${ESC}[`) && part.endsWith('m')) {
      const code = part.slice(2, -1);
      color = code === '0' ? undefined : (ANSI_VARS[code] ?? color);
      return null;
    }
    return part ? (
      <span key={i} style={{ color }}>
        {part}
      </span>
    ) : null;
  });
}

/** The classic developer console inside a tile: run PowerShell one-liners on the host. */
export const TerminalPane: React.FC = () => {
  const { stats } = useData();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const draft = useRef('');
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const outRef = useRef<HTMLDivElement | null>(null);
  const booted = useRef(false);

  // Same greeting as the classic console: fastfetch the first time the tab is shown.
  useEffect(() => {
    if (!visible || booted.current) return;
    booted.current = true;
    let live = true;
    runTerminalCommand('fastfetch')
      .then((out) => {
        if (live && out) {
          setEntries([
            {
              id: nextId.current++,
              command: 'fastfetch',
              output: out,
              isError: false,
              pending: false,
            },
          ]);
        }
      })
      .catch((err: unknown) => console.warn('[tiling] fastfetch failed', err));
    return () => {
      live = false;
    };
  }, [visible]);

  // Typing starts right away when the tab opens (esc hands the keyboard back to the tiling keys).
  useEffect(() => {
    if (visible) inputRef.current?.focus({ preventScroll: true });
  }, [visible]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll to the newest output when entries change
  useEffect(() => {
    if (outRef.current) outRef.current.scrollTop = outRef.current.scrollHeight;
  }, [entries]);

  const run = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd || busy) return;
    setInput('');
    setCursor(null);
    if (/^(clear|cls)$/i.test(cmd)) {
      setEntries([]);
      return;
    }
    const id = nextId.current++;
    setEntries((list) => [
      ...list,
      { id, command: cmd, output: '', isError: false, pending: true },
    ]);
    setBusy(true);
    let output: string;
    try {
      output = await runTerminalCommand(cmd);
    } catch (err) {
      output = `Error: ${err instanceof Error ? err.message : 'command execution failed'}`;
    }
    setEntries((list) =>
      list.map((e) =>
        e.id === id ? { ...e, output, isError: output.startsWith('Error:'), pending: false } : e,
      ),
    );
    setBusy(false);
    inputRef.current?.focus();
  };

  const recall = (step: -1 | 1) => {
    const past = entries.map((e) => e.command);
    if (past.length === 0) return;
    if (cursor === null) {
      if (step === 1) return;
      draft.current = input;
      setCursor(past.length - 1);
      setInput(past[past.length - 1]);
      return;
    }
    const next = cursor + step;
    if (next < 0) return;
    if (next >= past.length) {
      setCursor(null);
      setInput(draft.current);
      return;
    }
    setCursor(next);
    setInput(past[next]);
  };

  return (
    <div className="term" ref={ref}>
      <div className="term-out" ref={outRef}>
        {entries.length === 0 ? (
          <div className="dim">
            {stats.username}@{stats.hostname.toLowerCase()} — type a command, ⏎ to run, esc to leave
          </div>
        ) : null}
        {entries.map((e) => (
          <div key={e.id} className="term-e">
            <div className="term-cmd">
              <span className="pr">❯</span> {e.command}
            </div>
            <pre className={`term-res${e.isError ? ' bad' : ''}`}>
              {e.pending ? '…' : ansi(e.output)}
            </pre>
          </div>
        ))}
      </div>
      <div className="srch term-in">
        <span className="pr">❯</span>
        <input
          ref={inputRef}
          aria-label="Terminal command"
          placeholder={busy ? 'running…' : 'type a command (help, clear)'}
          spellCheck={false}
          autoComplete="off"
          disabled={busy}
          value={input}
          onChange={(e) => {
            setInput(e.currentTarget.value);
            setCursor(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void run(input);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              recall(-1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              recall(1);
            }
          }}
        />
      </div>
    </div>
  );
};
