import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { runTerminalCommand } from '../../../../services/hostBridge';
import { Icon } from '../icons';
import { useLive } from '../live';
import type { CssVars } from '../types';
import { useViewActive } from '../ui';

interface Entry {
  id: number;
  command: string;
  output: string;
  time: string;
  error: boolean;
  pending: boolean;
}

const PRESETS = ['fastfetch', 'ipconfig', 'tasklist', 'uptime', 'clear'] as const;

const UPTIME_CMD =
  '(get-date) - (gcim Win32_OperatingSystem).LastBootUpTime | Select-Object Days, Hours, Minutes';

const ANSI_COLORS: Record<string, string> = {
  '31': '#f38ba8',
  '32': '#a6e3a1',
  '33': '#f9e2af',
  '34': '#89b4fa',
  '35': '#cba6f7',
  '36': '#89dceb',
  '37': '#cdd6f4',
};

const ESC = String.fromCharCode(27);

/** Minimal SGR colour renderer: the host prints fastfetch with 8-colour escapes. */
function ansi(text: string): ReactNode {
  const normalized = text.replaceAll('\\u001b', ESC).replaceAll('\\x1b', ESC);
  if (!normalized.includes(ESC)) return text;
  const parts = normalized.split(new RegExp(`(${ESC}\\[\\d+m)`, 'g'));
  let color: string | undefined;
  return parts.map((part, index) => {
    if (part.startsWith(`${ESC}[`) && part.endsWith('m')) {
      const code = part.slice(2, -1);
      color = code === '0' ? undefined : (ANSI_COLORS[code] ?? color);
      return null;
    }
    if (!part) return null;
    const style: CssVars = { color };
    return (
      <span key={index} style={style}>
        {part}
      </span>
    );
  });
}

const clock = () =>
  new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

/** Developer console: runs PowerShell through the host (gated by Settings → Developer tab). */
export function TerminalTab() {
  const user = useLive((p) => p.stats.username);
  const host = useLive((p) => p.stats.hostname);
  const active = useViewActive();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [recall, setRecall] = useState<number | null>(null);
  const draft = useRef('');
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (entries.length > 0) endRef.current?.scrollIntoView({ block: 'end' });
  }, [entries]);

  // The field is disabled while a command runs, which drops focus: hand it back afterwards.
  useEffect(() => {
    if (!busy && active) inputRef.current?.focus({ preventScroll: true });
  }, [busy, active]);

  useEffect(() => {
    let live = true;
    runTerminalCommand('fastfetch')
      .then((output) => {
        if (!live || !output) return;
        setEntries([
          {
            id: nextId.current++,
            command: 'fastfetch',
            output,
            time: 'ready',
            error: output.startsWith('Error:'),
            pending: false,
          },
        ]);
      })
      .catch((error: unknown) => console.warn('[bento] terminal greeting failed', error));
    return () => {
      live = false;
    };
  }, []);

  const run = async (raw: string) => {
    const command = raw.trim();
    if (!command || busy) return;
    setInput('');
    setRecall(null);
    if (/^(clear|cls)$/i.test(command)) {
      setEntries([]);
      return;
    }
    const id = nextId.current++;
    setEntries((list) => [
      ...list,
      { id, command, output: '', time: clock(), error: false, pending: true },
    ]);
    setBusy(true);
    try {
      const output = await runTerminalCommand(command);
      setEntries((list) =>
        list.map((e) =>
          e.id === id ? { ...e, output, error: output.startsWith('Error:'), pending: false } : e,
        ),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Command execution failed';
      setEntries((list) =>
        list.map((e) =>
          e.id === id ? { ...e, output: `Error: ${message}`, error: true, pending: false } : e,
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const past = entries.map((e) => e.command);
    if (event.key === 'Enter') {
      event.preventDefault();
      void run(input);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (past.length === 0) return;
      if (recall === null) {
        draft.current = input;
        setRecall(past.length - 1);
        setInput(past[past.length - 1]);
      } else if (recall > 0) {
        setRecall(recall - 1);
        setInput(past[recall - 1]);
      }
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (recall === null) return;
      if (recall < past.length - 1) {
        setRecall(recall + 1);
        setInput(past[recall + 1]);
      } else {
        setRecall(null);
        setInput(draft.current);
      }
    }
  };

  const hue: CssVars = { '--h': 140 };

  return (
    <div className="card tmx" style={hue}>
      <div className="tmx-h">
        <span className="tmx-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="tmx-t">
          {user || 'user'}@{host || 'host'}:~ (canopy-powershell)
        </span>
        <span className="tmx-p">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="chip"
              disabled={busy}
              title={preset === 'uptime' ? UPTIME_CMD : preset}
              onClick={() => void run(preset === 'uptime' ? UPTIME_CMD : preset)}
            >
              {preset}
            </button>
          ))}
        </span>
      </div>
      <div className="tmx-b scroll">
        {entries.length === 0 ? (
          <div className="ls-empty">Type a PowerShell command below and press Enter.</div>
        ) : null}
        {entries.map((entry) => (
          <div key={entry.id} className="tmx-e">
            <div className="tmx-c">
              <b>❯</b>
              <span>{entry.command === UPTIME_CMD ? 'uptime' : entry.command}</span>
              <small>{entry.time}</small>
            </div>
            <pre className={entry.error ? 'tmx-o err' : 'tmx-o'}>
              {entry.pending ? 'Running…' : ansi(entry.output)}
            </pre>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form
        className="tmx-f"
        onSubmit={(event) => {
          event.preventDefault();
          void run(input);
        }}
      >
        <b>❯</b>
        <input
          ref={inputRef}
          value={input}
          disabled={busy}
          spellCheck={false}
          autoComplete="off"
          aria-label="Terminal command"
          placeholder={busy ? 'Executing…' : 'Type a PowerShell command or script…'}
          onChange={(event) => {
            setInput(event.target.value);
            setRecall(null);
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="submit"
          className="btn pri"
          disabled={busy || input.trim() === ''}
          aria-label="Run command"
        >
          <Icon name="send" />
          Run
        </button>
      </form>
    </div>
  );
}
