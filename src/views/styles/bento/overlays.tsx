import { useEffect, useMemo, useRef, useState } from 'react';
import { COLS, isBuiltinProfile, PROFILE_BLURB, pack, ROWS, sizeOf, WIDGETS } from './catalog';
import { Icon, type IconName } from './icons';
import { resolveHue, useBentoTheme } from './theme';
import type { BoardItem, CssVars, ProfileMap, WidgetId } from './types';

/* ---------------------------------------------------------------- profile thumbnail */

/** Miniature of a profile's packed layout (56x30). */
export function ProfileThumb({ items }: { items: readonly BoardItem[] }) {
  const theme = useBentoTheme();
  const { pos } = pack(items);
  return (
    <div className="th">
      {items.map((item) => {
        const p = pos[item.id];
        if (!p) return null;
        const [w, h] = sizeOf(item);
        const style: CssVars = {
          '--c': resolveHue(theme, WIDGETS[item.id].hue),
          left: `calc(${(p.x / COLS) * 100}% + 1px)`,
          top: `calc(${(p.y / ROWS) * 100}% + 1px)`,
          width: `calc(${(w / COLS) * 100}% - 2px)`,
          height: `calc(${(h / ROWS) * 100}% - 2px)`,
        };
        return <i key={item.id} style={style} />;
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- widget drawer */

interface DrawerProps {
  open: boolean;
  items: readonly BoardItem[];
  onToggle: (id: WidgetId, present: boolean) => void;
}

export function Drawer({ open, items, onToggle }: DrawerProps) {
  const theme = useBentoTheme();
  return (
    <aside
      className={open ? 'drawer on' : 'drawer'}
      aria-label="Widget drawer"
      aria-hidden={!open}
      {...(open ? {} : ({ inert: '' } as object))}
    >
      <div className="dr-h">
        <Icon name="layout" />
        <b>Widget drawer</b>
        <small>{items.length} on board</small>
      </div>
      <div className="dr-g">
        {(Object.keys(WIDGETS) as WidgetId[]).map((id) => {
          const def = WIDGETS[id];
          const present = items.some((i) => i.id === id);
          const style: CssVars = { '--h': resolveHue(theme, def.hue) };
          return (
            <button
              key={id}
              type="button"
              className={present ? 'dt on' : 'dt'}
              style={style}
              aria-pressed={present}
              onClick={() => onToggle(id, present)}
            >
              <span className="ic">
                <Icon name={def.icon} />
              </span>
              <b>{def.name}</b>
              <small>{def.desc}</small>
              <span className="st">
                <Icon name={present ? 'check' : 'plus'} />
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

/* ---------------------------------------------------------------- profile menu */

interface ProfileMenuProps {
  open: boolean;
  profiles: ProfileMap;
  active: string;
  items: readonly BoardItem[];
  onSwitch: (name: string) => void;
  onDelete: (name: string) => void;
  onSave: (name: string) => void;
  onReset: () => void;
}

export function ProfileMenu(props: ProfileMenuProps) {
  const { open, profiles, active, items } = props;
  const [name, setName] = useState('');
  const save = () => {
    props.onSave(name);
    setName('');
  };
  return (
    <div
      className={open ? 'pm on' : 'pm'}
      id="bento-profile-menu"
      aria-hidden={!open}
      {...(open ? {} : ({ inert: '' } as object))}
    >
      {Object.keys(profiles).map((n) => {
        const list = n === active ? items : profiles[n];
        const blurb = PROFILE_BLURB[n] ?? '';
        return (
          <div key={n} className="pm-row">
            <button
              type="button"
              className={n === active ? 'pm-i on' : 'pm-i'}
              onClick={() => props.onSwitch(n)}
            >
              <ProfileThumb items={list} />
              <div>
                <b>{n}</b>
                <small>
                  {list.length} widgets{blurb}
                </small>
              </div>
              {n === active ? <Icon name="check" /> : null}
            </button>
            {isBuiltinProfile(n) ? null : (
              <button
                type="button"
                className="btn sq"
                title="Delete"
                aria-label={`Delete profile ${n}`}
                onClick={() => props.onDelete(n)}
              >
                <Icon name="trash" />
              </button>
            )}
          </div>
        );
      })}
      <hr />
      <div className="acts">
        <input
          className="inp"
          aria-label="New profile name"
          placeholder="Save current layout as…"
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
          }}
        />
        <button
          type="button"
          className="btn pri sq"
          title="Save as new profile"
          aria-label="Save as new profile"
          onClick={save}
        >
          <Icon name="plus" />
        </button>
      </div>
      <div className="acts acts-tight">
        <button type="button" className="btn" onClick={props.onReset}>
          <Icon name="refresh" />
          Reset layout
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- command palette */

export interface PaletteCommand {
  title: string;
  icon: IconName;
  shortcut: string;
  run: () => void;
}

interface PaletteProps {
  open: boolean;
  commands: readonly PaletteCommand[];
  onClose: () => void;
}

export function Palette({ open, commands, onClose }: PaletteProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelected(0);
    const opener = document.activeElement;
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(id);
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, [open]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return commands.filter((c) => c.title.toLowerCase().includes(needle)).slice(0, 40);
  }, [commands, query]);

  const index = Math.min(selected, results.length - 1);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll again whenever the selection moves
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, index]);

  const choose = (command: PaletteCommand | undefined) => {
    onClose();
    command?.run();
  };

  return (
    <div
      className={open ? 'pal on' : 'pal'}
      aria-hidden={!open}
      {...(open ? {} : ({ inert: '' } as object))}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pal-b" role="dialog" aria-modal="true" aria-label="Command palette">
        <label className="search">
          <Icon name="search" />
          <input
            ref={inputRef}
            value={query}
            placeholder="Jump to a tab, switch profile, toggle something…"
            autoComplete="off"
            aria-label="Search commands"
            role="combobox"
            aria-expanded="true"
            aria-controls="bento-palette-list"
            aria-activedescendant={results.length > 0 ? `bento-palette-opt-${index}` : undefined}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelected(Math.min(results.length - 1, index + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelected(Math.max(0, index - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                choose(results[index]);
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
              }
            }}
          />
        </label>
        <div
          className="pal-l"
          role="listbox"
          id="bento-palette-list"
          aria-label="Commands"
          ref={listRef}
        >
          {results.map((command, i) => (
            <button
              key={command.title}
              type="button"
              role="option"
              id={`bento-palette-opt-${i}`}
              aria-selected={i === index}
              tabIndex={-1}
              className={i === index ? 'pal-i sel' : 'pal-i'}
              onClick={() => choose(command)}
            >
              <Icon name={command.icon} />
              {command.title}
              <small>{command.shortcut}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
