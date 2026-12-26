import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  UI_STYLE_IDS,
  UI_STYLE_META,
  type UiStyleId,
  UNDER_DEVELOPMENT_LABEL,
} from '../../../components/settings/styleChoices';
import { useSettings } from '../../../context/SettingsContext';
import { executePowerAction, launchApp, reloadUi } from '../../../services/hostBridge';
import { useReminders } from '../useReminders';
import { appIconName } from './apps';
import { useIsland } from './context';
import { Icon, type IconName } from './icons';
import { clamp, type IslandTheme, SCENE_POWER, SCENE_SETTINGS, SCENES, warn } from './model';
import { errText, reportFail, reportOk } from './notices';

const THEME_CYCLE: IslandTheme[] = ['canopy', 'adaptive', 'light'];
const STYLE_NAMES: Record<UiStyleId, string> = {
  classic: 'Canopy Classic',
  island: 'Dynamic Island',
  tiling: 'Tiling Shell',
  aurora: 'Aurora Glass',
  bento: 'Bento Board',
};
const MAX_ROWS = 60;

interface Cmd {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  run: () => void;
  keywords?: string;
}

const CALC_TOKEN = /\s*(\d+\.?\d*|\.\d+|\*\*|[-+*/%^()])/y;

/** + - * / % ^ and parentheses over decimals (no eval); null for anything that is not arithmetic. */
function calculate(expr: string): number | null {
  if (expr.length > 200) return null;
  const tokens: string[] = [];
  CALC_TOKEN.lastIndex = 0;
  while (CALC_TOKEN.lastIndex < expr.length) {
    const m = CALC_TOKEN.exec(expr);
    if (!m) {
      if (expr.slice(CALC_TOKEN.lastIndex).trim() !== '') return null;
      break;
    }
    tokens.push(m[1] === '^' ? '**' : m[1]);
  }
  let pos = 0;
  const bad = Symbol('syntax');
  const peek = () => tokens[pos];
  const atom = (): number => {
    const t = tokens[pos++];
    if (t === '(') {
      const v = sum();
      if (tokens[pos++] !== ')') throw bad;
      return v;
    }
    if (t === undefined || !/^[\d.]/.test(t)) throw bad;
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
    if (pos !== tokens.length) return null;
    const result = Number(raw.toPrecision(12));
    return Number.isFinite(result) ? result : null;
  } catch (err) {
    if (err === bad) return null;
    throw err;
  }
}

interface PaletteProps {
  onClose: () => void;
}

/** Island's own command palette: scenes, toggles, power, styles, apps, `=calc`, `vol 40`, `remind …`. */
export const Palette = ({ onClose }: PaletteProps) => {
  const { settings, updateSettings } = useSettings();
  const {
    data,
    actions,
    goTab,
    notify,
    theme,
    setTheme,
    sceneCount,
    toggleAwake,
    toggleDnd,
    setMasterVolume,
    collapse,
    pushLayer,
  } = useIsland();
  const { add: addReminder } = useReminders();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => pushLayer(() => closeRef.current()), [pushLayer]);
  useEffect(() => {
    const opener = document.activeElement;
    inputRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);

  const base = useMemo<Cmd[]>(() => {
    const out: Cmd[] = [];
    for (let i = 0; i < sceneCount; i++) {
      const scene = SCENES[i];
      out.push({
        id: `scene:${scene.id}`,
        label: `Go to ${scene.name}`,
        hint: i < 9 ? `Scene · ${i + 1}` : 'Scene · 0',
        icon: scene.icon,
        run: () => goTab(i),
      });
    }
    const power = (action: 'lock' | 'sleep' | 'hibernate', label: string, icon: IconName) =>
      out.push({
        id: `power:${action}`,
        label,
        hint: 'Power',
        icon,
        keywords: 'power',
        run: () => {
          executePowerAction(action)
            .then((ok) => {
              if (!ok) reportFail(notify, `${label} failed`, 'The host rejected the request', icon);
            })
            .catch((err: unknown) => {
              warn(`power action ${action} failed`, err);
              reportFail(notify, `${label} failed`, errText(err), icon);
            });
        },
      });
    out.push(
      {
        id: 'media:toggle',
        label: data.isMusicPlaying ? 'Pause playback' : 'Resume playback',
        hint: 'Media · K',
        icon: data.isMusicPlaying ? 'pause' : 'play',
        run: actions.playPause,
      },
      {
        id: 'media:next',
        label: 'Next track',
        hint: 'Media · .',
        icon: 'next',
        run: actions.next,
      },
      {
        id: 'media:prev',
        label: 'Previous track',
        hint: 'Media · ,',
        icon: 'prev',
        run: actions.prev,
      },
      {
        id: 'mic:mute',
        label: data.micMuted ? 'Unmute microphone' : 'Mute microphone',
        hint: 'Audio',
        icon: 'mic',
        run: actions.toggleMicMute,
      },
      {
        id: 'toggle:awake',
        label: data.caffeineActive ? 'Stay awake: turn off' : 'Stay awake: turn on',
        hint: 'Toggle',
        icon: 'coffee',
        keywords: 'caffeine sleep awake',
        run: () => void toggleAwake(),
      },
      {
        id: 'toggle:dnd',
        label: data.dndActive ? 'Do not disturb: turn off' : 'Do not disturb: turn on',
        hint: 'Toggle',
        icon: 'moon',
        run: () => void toggleDnd(),
      },
      {
        id: 'theme:cycle',
        label: 'Cycle theme',
        hint: `Theme · ${theme}`,
        icon: 'palette',
        keywords: 'dark light adaptive canopy',
        run: () => setTheme(THEME_CYCLE[(THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length]),
      },
      {
        id: 'ui:collapse',
        label: 'Collapse to pill',
        hint: 'Esc',
        icon: 'island',
        run: collapse,
      },
    );
    power('lock', 'Lock workstation', 'lock');
    power('sleep', 'Sleep PC', 'moon');
    power('hibernate', 'Hibernate', 'snowflake');
    out.push(
      {
        id: 'power:more',
        label: 'Restart or shut down…',
        hint: 'Power · hold to confirm',
        icon: 'power',
        keywords: 'restart shutdown sign out',
        run: () => goTab(SCENE_POWER),
      },
      {
        id: 'ui:reload',
        label: 'Reload Canopy UI',
        hint: 'Action',
        icon: 'refresh',
        run: () => {
          reloadUi().catch(() => window.location.reload());
        },
      },
      {
        id: 'settings:open',
        label: 'Open settings',
        hint: 'Settings',
        icon: 'sliders',
        run: () => goTab(SCENE_SETTINGS),
      },
    );
    for (const id of UI_STYLE_IDS) {
      if (id === (settings.uiStyle ?? 'classic')) continue;
      out.push({
        id: `style:${id}`,
        label: `Switch to ${STYLE_NAMES[id]}`,
        hint: UI_STYLE_META[id].underDevelopment ? UNDER_DEVELOPMENT_LABEL : 'UI style',
        icon: 'grid',
        keywords: 'style layout',
        run: () => updateSettings({ uiStyle: id }),
      });
    }
    for (const app of data.installedApps) {
      out.push({
        id: `app:${app.id || app.name}`,
        label: `Launch ${app.name}`,
        hint: app.category || 'App',
        icon: appIconName(app),
        run: () => {
          launchApp(app.path || app.name)
            .then((ok) => {
              if (!ok) reportFail(notify, `Couldn't launch ${app.name}`, 'The host rejected it');
            })
            .catch((err: unknown) =>
              reportFail(notify, `Couldn't launch ${app.name}`, errText(err)),
            );
        },
      });
    }
    return out;
  }, [
    sceneCount,
    data.isMusicPlaying,
    data.micMuted,
    data.caffeineActive,
    data.dndActive,
    data.installedApps,
    actions,
    goTab,
    notify,
    theme,
    setTheme,
    toggleAwake,
    toggleDnd,
    collapse,
    settings.uiStyle,
    updateSettings,
  ]);

  const rows = useMemo<Cmd[]>(() => {
    const q = query.trim();
    const dynamic: Cmd[] = [];
    if (q.startsWith('=')) {
      const expr = q.slice(1).trim();
      const value = expr ? calculate(expr) : null;
      if (value !== null) {
        dynamic.push({
          id: 'calc',
          label: `${expr} = ${value}`,
          hint: 'Copy result',
          icon: 'calc',
          run: () => {
            navigator.clipboard
              .writeText(String(value))
              .then(() => reportOk(notify, 'Copied', String(value), 'Calc', 'calc'))
              .catch(() => reportFail(notify, "Couldn't copy", 'Clipboard is unavailable', 'calc'));
          },
        });
      }
    }
    const level = (re: RegExp) => {
      const m = q.match(re);
      return m ? clamp(Number.parseInt(m[1], 10), 0, 100) : null;
    };
    const vol = level(/^(?:vol|volume)\s+(\d{1,3})$/i);
    if (vol !== null) {
      dynamic.push({
        id: 'vol',
        label: `Set volume to ${vol}%`,
        hint: 'Audio',
        icon: 'vol',
        run: () => setMasterVolume(vol, 'key'),
      });
    }
    const bri = level(/^(?:bri|brightness)\s+(\d{1,3})$/i);
    if (bri !== null) {
      dynamic.push({
        id: 'bri',
        label: `Set brightness to ${bri}%`,
        hint: 'Display',
        icon: 'sun',
        run: () => actions.setBrightness(bri),
      });
    }
    const remind = q.match(/^(?:remind|reminder)\s+(.+)$/i);
    if (remind) {
      const text = remind[1].trim();
      dynamic.push({
        id: 'remind',
        label: `Remind me: “${text}”`,
        hint: 'In 1 hour',
        icon: 'bell',
        run: () => {
          const at = new Date(Date.now() + 3_600_000);
          const date = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
          const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
          addReminder(date, text, time);
          reportOk(notify, 'Reminder added', `${text} · ${time}`, 'Calendar', 'bell');
        },
      });
    }
    if (dynamic.length > 0) return dynamic;
    if (!q) return base.slice(0, MAX_ROWS);
    const needle = q.toLowerCase();
    const scored: Array<{ cmd: Cmd; score: number }> = [];
    for (const cmd of base) {
      const label = cmd.label.toLowerCase();
      let score = -1;
      if (
        label.startsWith(needle) ||
        label.replace(/^(go to|launch|switch to) /, '').startsWith(needle)
      )
        score = 0;
      else if (label.includes(needle)) score = 1;
      else if (cmd.hint.toLowerCase().includes(needle) || cmd.keywords?.includes(needle)) score = 2;
      if (score >= 0) scored.push({ cmd, score });
    }
    return scored
      .sort((a, b) => a.score - b.score)
      .slice(0, MAX_ROWS)
      .map((s) => s.cmd);
  }, [query, base, notify, setMasterVolume, actions, addReminder]);

  const active = rows.length === 0 ? 0 : Math.min(index, rows.length - 1);
  useEffect(() => {
    const row = listRef.current?.children[active];
    if (row instanceof HTMLElement) row.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (cmd: Cmd | undefined) => {
    if (!cmd) return;
    onClose();
    cmd.run();
  };

  return (
    <div
      className="pal-wrap"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pal" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="pal-in">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            value={query}
            role="combobox"
            aria-label="Search commands"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={rows.length > 0 ? `${listId}-${active}` : undefined}
            placeholder="Type a command, app, or = 12*4…"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIndex(rows.length === 0 ? 0 : (active + 1) % rows.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex(rows.length === 0 ? 0 : (active - 1 + rows.length) % rows.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                run(rows[active]);
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-list" role="listbox" id={listId} aria-label="Commands" ref={listRef}>
          {rows.length === 0 ? (
            <div className="pal-empty">No matching commands</div>
          ) : (
            rows.map((cmd, i) => (
              <div
                key={cmd.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                className={`pal-row${i === active ? ' on' : ''}`}
                onMouseMove={() => {
                  if (i !== active) setIndex(i);
                }}
                onClick={() => run(cmd)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') run(cmd);
                }}
              >
                <span className="pal-ico">
                  <Icon name={cmd.icon} size={15} />
                </span>
                <b>{cmd.label}</b>
                <small>{cmd.hint}</small>
              </div>
            ))
          )}
        </div>
        <div className="pal-ft">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>↵</kbd> run
          </span>
          <span className="pal-tip">= calc · vol 40 · bri 70 · remind …</span>
        </div>
      </div>
    </div>
  );
};
