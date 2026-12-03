import { useEffect, useState } from 'react';
import {
  getMicState,
  launchApp,
  setAudioSessionMute,
  setMicMute,
} from '../../../../services/hostBridge';
import { useClipboardHistory } from '../clipboard';
import { Icon, type IconName } from '../icons';
import { useSessions } from '../sessions';
import { isRecord, readStored, writeStored } from '../storage';
import { useToast } from '../toast';
import type { CssVars } from '../types';
import { Chip, Hd, Slider } from '../ui';
import { useThrottled } from '../util';

/* ---------------------------------------------------------------- tasks */

interface Task {
  t: string;
  d: boolean;
}

function loadTasks(): Task[] {
  const raw = readStored('todo');
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Task => isRecord(item) && typeof item.t === 'string')
    .map((item) => ({ t: item.t, d: item.d === true }));
}

export function TodoWidget() {
  const [tasks, setTasks] = useState<Task[]>(loadTasks);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    writeStored('todo', tasks);
  }, [tasks]);

  const done = tasks.filter((t) => t.d).length;

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setTasks((list) => [...list, { t: text, d: false }]);
    setDraft('');
  };

  return (
    <>
      <Hd icon="check" label="Tasks" sp={<Chip ac>{`${done}/${tasks.length}`}</Chip>} />
      <div className="ls todo">
        {tasks.length === 0 ? (
          <div className="ls-empty">Nothing to do — add a task below.</div>
        ) : null}
        {tasks.map((task, i) => (
          <div key={`${i}-${task.t}`} className="li-wrap">
            <button
              type="button"
              className={task.d ? 'li done' : 'li'}
              onClick={() =>
                setTasks((list) => list.map((t, n) => (n === i ? { ...t, d: !t.d } : t)))
              }
            >
              <span className="ck">
                <Icon name="check" />
              </span>
              <span>{task.t}</span>
            </button>
            <button
              type="button"
              className="li-x"
              aria-label={`Delete task ${task.t}`}
              onClick={() => setTasks((list) => list.filter((_, n) => n !== i))}
            >
              <Icon name="x" />
            </button>
          </div>
        ))}
      </div>
      <input
        className="inp add-row v-ML"
        aria-label="Add a task"
        placeholder="Add a task…  ↵"
        autoComplete="off"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add();
        }}
      />
    </>
  );
}

/* ---------------------------------------------------------------- clipboard */

const CLIP_ICON: Record<string, IconName | null> = {
  cmd: 'terminal',
  url: 'link',
  text: 'file',
  ip: 'hash',
  color: null,
};

export function ClipWidget() {
  const { items, copy, paste } = useClipboardHistory();
  const toast = useToast();
  const pasteIn = () =>
    void paste().then((ok) => {
      if (!ok) toast('Clipboard is unavailable', { icon: 'x', ms: 1600 });
    });
  return (
    <>
      <Hd
        icon="clipboard"
        label="Clipboard"
        sp={
          <>
            <Chip>{items.length} items</Chip>
            <button
              type="button"
              className="btn sq btn-mini"
              title="Paste from clipboard"
              aria-label="Paste from clipboard"
              onClick={pasteIn}
            >
              <Icon name="clipboard" />
            </button>
          </>
        }
      />
      <div className="ls cl">
        {items.length === 0 ? (
          <div className="ls-empty">Select text and copy it, or paste from the clipboard.</div>
        ) : null}
        {items.map((item) => {
          const glyph = CLIP_ICON[item.kind];
          const swatch: CssVars = { background: item.value };
          return (
            <button
              key={item.value}
              type="button"
              className="li"
              onClick={() =>
                void copy(item).then((ok) =>
                  toast(ok ? `Copied · ${item.value.slice(0, 30)}` : 'Clipboard is unavailable', {
                    icon: ok ? 'copy' : 'x',
                    ms: 1600,
                  }),
                )
              }
            >
              {item.kind === 'color' ? (
                <span className="sw" style={swatch} />
              ) : glyph ? (
                <Icon name={glyph} />
              ) : null}
              <code>{item.value}</code>
              <small className="v-ML">{item.kind}</small>
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- discord voice */

/**
 * Discord status from real host data. The host exposes Discord's Windows audio session: it is
 * active while a voice call (or any audio) is open, and it carries the real per-app volume and
 * mute. A voice-channel roster needs Discord's authorised local RPC, so none is shown.
 */
export function DiscordWidget() {
  const { sessions, setVolume } = useSessions();
  const session = sessions.find((s) => s.name.toLowerCase().includes('discord'));
  const [muted, setMuted] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micKnown, setMicKnown] = useState(false);
  const sessionMuted = session?.muted ?? false;
  const live = session?.is_active === true;

  useEffect(() => setMuted(sessionMuted), [sessionMuted]);

  useEffect(() => {
    let alive = true;
    getMicState()
      .then((mic) => {
        if (!alive) return;
        setMicMuted(mic.muted);
        setMicKnown(true);
      })
      .catch((error: unknown) => console.warn('[bento] mic state unavailable', error));
    return () => {
      alive = false;
    };
  }, []);

  const writeVolume = useThrottled((level: number) => {
    if (session) setVolume(session.id, level);
  }, 60);

  const toggleMute = () => {
    if (!session) return;
    const next = !muted;
    setMuted(next);
    setAudioSessionMute(session.id, next).catch((error: unknown) =>
      console.warn('[bento] could not mute Discord', error),
    );
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    setMicMute(next).catch((error: unknown) => console.warn('[bento] could not mute mic', error));
  };

  const openDiscord = () => {
    launchApp('discord://').catch((error: unknown) =>
      console.warn('[bento] could not open Discord', error),
    );
  };

  const status = !session ? 'Not running' : live ? 'In voice' : 'Idle';
  const sub = !session
    ? 'Open Discord to control it here'
    : live
      ? 'Voice or audio is live'
      : 'No call or audio right now';
  const master = session?.volume ?? 0;

  return (
    <>
      <Hd
        icon="headphones"
        label="Discord"
        sp={
          <Chip ac={live} className="v-ML">
            {status}
          </Chip>
        }
      />
      <div className="dc">
        <div className={live ? 'dc-st live' : 'dc-st'}>
          <span className="dc-orb">
            <Icon name="headphones" />
          </span>
          <div className="dc-tx">
            <b>{status}</b>
            <small className="v-ML">{sub}</small>
          </div>
        </div>
        {session ? (
          <>
            <div className="dc-act v-ML">
              <button
                type="button"
                className={muted ? 'dc-b on' : 'dc-b'}
                aria-pressed={muted}
                onClick={toggleMute}
              >
                <Icon name={muted ? 'mute' : 'volume'} />
                {muted ? 'Unmute' : 'Mute'}
              </button>
              {micKnown ? (
                <button
                  type="button"
                  className={micMuted ? 'dc-b on' : 'dc-b'}
                  aria-pressed={micMuted}
                  onClick={toggleMic}
                >
                  <Icon name="mic" />
                  {micMuted ? 'Mic off' : 'Mic on'}
                </button>
              ) : null}
            </div>
            <div className="dc-vol">
              <Icon name={muted ? 'mute' : 'volume'} />
              <Slider
                label="Discord volume"
                value={master / 100}
                onChange={(v) => writeVolume(Math.round(v * 100))}
              />
              <b>{Math.round(master)}</b>
            </div>
          </>
        ) : (
          <button type="button" className="dc-b dc-open v-ML" onClick={openDiscord}>
            <Icon name="link" />
            Open Discord
          </button>
        )}
      </div>
    </>
  );
}
