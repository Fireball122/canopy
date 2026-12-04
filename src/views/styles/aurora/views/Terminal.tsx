import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { runTerminalCommand } from '../../../../services/hostBridge';
import { rise } from '../shared';

interface Entry {
  id: string;
  command: string;
  output: string;
  time: string;
  error: boolean;
}

/** Kept at module level: the scene is unmounted when another tab is shown. */
let history: Entry[] = [];
let bootDone = false;

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

export const Terminal: React.FC = () => {
  const [entries, setEntries] = useState<Entry[]>(history);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const buffer = useRef('');
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const commit = useCallback((next: Entry[] | ((prev: Entry[]) => Entry[])) => {
    setEntries((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      history = value;
      return value;
    });
  }, []);

  useEffect(() => {
    if (bootDone) return undefined;
    bootDone = true;
    let live = true;
    runTerminalCommand('fastfetch')
      .then((res) => {
        if (live && res) {
          commit((prev) => [
            { id: 'boot', command: 'fastfetch', output: res, time: 'ready', error: false },
            ...prev,
          ]);
        }
      })
      .catch((err: unknown) => console.warn('[aurora] terminal start-up command failed', err));
    return () => {
      live = false;
      bootDone = history.some((e) => e.id === 'boot');
    };
  }, [commit]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever the log changes
  useEffect(() => {
    // Not scrollIntoView: it would also scroll the overflow-hidden shell root.
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [entries]);

  useEffect(() => {
    if (!busy) inputRef.current?.focus({ preventScroll: true });
  }, [busy]);

  const run = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd || busy) return;
    setInput('');
    setCursor(null);
    if (/^(clear|cls)$/i.test(cmd)) {
      commit([]);
      return;
    }
    const id = `c${Date.now()}`;
    const time = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    commit((prev) => [...prev, { id, command: cmd, output: '…', time, error: false }]);
    setBusy(true);
    try {
      const output = await runTerminalCommand(cmd);
      commit((prev) =>
        prev.map((e) => (e.id === id ? { ...e, output, error: output.startsWith('Error:') } : e)),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Command execution failed';
      commit((prev) =>
        prev.map((e) => (e.id === id ? { ...e, output: `Error: ${msg}`, error: true } : e)),
      );
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const past = entries.map((x) => x.command);
    if (e.key === 'Enter') {
      e.preventDefault();
      void run(input);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (past.length === 0) return;
      if (cursor === null) {
        buffer.current = input;
        setCursor(past.length - 1);
        setInput(past[past.length - 1]);
      } else if (cursor > 0) {
        setCursor(cursor - 1);
        setInput(past[cursor - 1]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cursor === null) return;
      if (cursor < past.length - 1) {
        setCursor(cursor + 1);
        setInput(past[cursor + 1]);
      } else {
        setCursor(null);
        setInput(buffer.current);
      }
    }
  };

  return (
    <>
      <div className="au-p-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">Developer</div>
          <h2 className="au-h-title">Terminal</h2>
        </div>
        <button
          type="button"
          className="au-pill sm"
          onClick={() => commit([])}
          disabled={entries.length === 0}
        >
          Clear
        </button>
      </div>
      <div className="au-card au-term au-rise" style={rise(1)}>
        <div ref={logRef} className="au-term-log au-scroll" role="log" aria-live="polite">
          {entries.length === 0 && (
            <div className="au-mx-empty">Type a command and press Enter</div>
          )}
          {entries.map((e) => (
            <div key={e.id} className="au-term-ent">
              <div className="au-term-cmd">
                <span>›</span>
                <b>{e.command}</b>
                <em>{e.time}</em>
              </div>
              <pre className={e.error ? 'err' : undefined}>{e.output.replace(ANSI, '')}</pre>
            </div>
          ))}
        </div>
        <label className="au-term-in">
          <span>›</span>
          <input
            ref={inputRef}
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={busy ? 'Running…' : 'Run a command'}
            aria-label="Terminal command"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </div>
    </>
  );
};
