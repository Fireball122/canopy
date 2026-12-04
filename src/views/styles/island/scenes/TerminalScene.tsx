import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { runTerminalCommand } from '../../../../services/hostBridge';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { warn } from '../model';
import { errText } from '../notices';

interface SceneProps {
  active: boolean;
}

interface Entry {
  id: number;
  command: string;
  output: string;
  at: string;
  error: boolean;
  pending: boolean;
}

const PRESETS = ['fastfetch', 'ipconfig', 'tasklist', 'uptime', 'clear'] as const;
const ANSI_COLORS: Record<string, string> = {
  '31': '#e0524f',
  '32': '#74a86c',
  '33': '#e6b450',
  '34': '#6cb4d6',
  '35': '#b69cff',
  '36': '#6cb4d6',
  '37': 'var(--text)',
};
const ESC = String.fromCharCode(27);
const ANSI_SPLIT = new RegExp(`(${ESC}\\[\\d+m)`, 'g');

/** Renders SGR colour codes (`ESC[32m`) as coloured spans; plain text is returned untouched. */
function ansi(text: string): ReactNode {
  const normalized = text.replaceAll('\\u001b', ESC).replaceAll('\\x1b', ESC);
  if (!normalized.includes(ESC)) return text;
  let colour: string | undefined;
  return normalized.split(ANSI_SPLIT).map((part, i) => {
    if (part.startsWith(`${ESC}[`) && part.endsWith('m')) {
      const code = part.slice(2, -1);
      colour = code === '0' ? undefined : (ANSI_COLORS[code] ?? colour);
      return null;
    }
    return part ? (
      <span key={i} style={{ color: colour }}>
        {part}
      </span>
    ) : null;
  });
}

/** Developer terminal (only in the dock when "Terminal tab" is enabled): runs through the host. */
export const TerminalScene = ({ active }: SceneProps) => {
  const { data, mode } = useIsland();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const draft = useRef('');
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const bootRan = useRef(false);
  const visible = active && mode === 'full';

  useEffect(() => {
    if (entries.length > 0) endRef.current?.scrollIntoView({ block: 'end' });
  }, [entries]);

  // Hand focus to the prompt when the scene opens and after each command.
  useEffect(() => {
    if (!visible || busy) return;
    const id = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 80);
    return () => window.clearTimeout(id);
  }, [visible, busy]);

  const run = async (raw: string) => {
    const command = raw.trim();
    if (!command || busy) return;
    if (command === 'clear' || command === 'cls') {
      setEntries([]);
      setInput('');
      setCursor(null);
      return;
    }
    const id = nextId.current++;
    const at = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    setEntries((prev) => [...prev, { id, command, output: '', at, error: false, pending: true }]);
    setInput('');
    setCursor(null);
    setBusy(true);
    const settle = (output: string, error: boolean) =>
      setEntries((prev) =>
        prev.map((e) => (e.id === id ? { ...e, output, error, pending: false } : e)),
      );
    try {
      const output = await runTerminalCommand(command);
      settle(output || '(no output)', output.startsWith('Error:'));
    } catch (err) {
      warn(`terminal command "${command}" failed`, err);
      settle(`Error: ${errText(err)}`, true);
    } finally {
      setBusy(false);
    }
  };

  // First open: same fastfetch banner as the classic terminal.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on first open
  useEffect(() => {
    if (!visible || bootRan.current) return;
    bootRan.current = true;
    void run('fastfetch');
  }, [visible]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const past = entries.map((x) => x.command);
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (past.length === 0) return;
      if (cursor === null) draft.current = input;
      const next = cursor === null ? past.length - 1 : Math.max(0, cursor - 1);
      setCursor(next);
      setInput(past[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cursor === null) return;
      if (cursor < past.length - 1) {
        setCursor(cursor + 1);
        setInput(past[cursor + 1]);
      } else {
        setCursor(null);
        setInput(draft.current);
      }
    }
  };

  return (
    <div className="term card">
      <div className="tm-h">
        <div className="eyebrow">
          <Icon name="terminal" size={13} />
          {data.stats.username || 'user'}@{data.stats.hostname || 'canopy'} · powershell
        </div>
        <div className="tm-presets">
          {PRESETS.map((name) => (
            <button type="button" key={name} disabled={busy} onClick={() => void run(name)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="tm-out" aria-live="polite">
        {entries.length === 0 && (
          <div className="tm-empty">Type a PowerShell command and press Enter.</div>
        )}
        {entries.map((e) => (
          <div className="tm-e" key={e.id}>
            <div className="tm-c">
              <b>❯</b>
              <span>{e.command}</span>
              <small>{e.at}</small>
            </div>
            <pre className={e.error ? 'err' : undefined}>
              {e.pending ? <Icon name="refresh" size={13} className="spin" /> : ansi(e.output)}
            </pre>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form
        className="tm-in"
        onSubmit={(e) => {
          e.preventDefault();
          void run(input);
        }}
      >
        <b>❯</b>
        <input
          ref={inputRef}
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={busy ? 'Running…' : 'Type a PowerShell command or script…'}
          aria-label="Terminal command"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="tchip on" disabled={busy || !input.trim()}>
          <Icon name="send" size={13} />
          Run
        </button>
      </form>
    </div>
  );
};
