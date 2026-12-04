import type React from 'react';
import { type CSSProperties, type RefObject, useEffect, useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  getInstalledApps,
  type InstalledAppItem,
  launchApp,
  pickExecutable,
} from '../../../../services/hostBridge';
import { Ic, type IconName } from '../icons';
import { placeInQuickLaunch } from '../quickApps';
import { rise, type ToastFn } from '../shared';

interface AppsProps {
  apps: InstalledAppItem[];
  searchRef: RefObject<HTMLInputElement>;
  toast: ToastFn;
}

const CATEGORY_COLORS: Record<string, [string, string]> = {
  browser: ['#ff8a5c', '#e0453a'],
  developer: ['#6aa8ff', '#3a5cf0'],
  system: ['#8aa0b8', '#4a5d78'],
  productivity: ['#f2c35c', '#d98b2a'],
  utilities: ['#5fd0b0', '#2a8f78'],
  creative: ['#e87ac6', '#9a4fd8'],
  games: ['#8ad06a', '#3f9a3a'],
  media: ['#e0607a', '#a83a64'],
};

const FALLBACK_COLORS: Array<[string, string]> = [
  ['#7aa8ff', '#4a5cf0'],
  ['#f2a26b', '#d9602a'],
  ['#5fd0b0', '#2a8f78'],
  ['#e87ac6', '#9a4fd8'],
];

function colorsFor(category: string): [string, string] {
  const known = CATEGORY_COLORS[category.toLowerCase()];
  if (known) return known;
  let h = 0;
  for (const ch of category) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length];
}

const ICON_RULES: Array<[RegExp, IconName]> = [
  [/terminal|powershell|command prompt|\bcmd\b|wsl/i, 'terminal'],
  [/code|studio|developer|git|idea|rider|vim/i, 'code'],
  [/explorer|folder|files?\b/i, 'folder'],
  [/edge|chrome|brave|firefox|opera|vivaldi|browser/i, 'compass'],
  [/calc/i, 'calc'],
  [/paint|photo|gimp|draw|figma|krita|blender/i, 'palette'],
  [/snip|screenshot/i, 'scissors'],
  [/task manager|monitor|resource|cpu/i, 'cpu'],
  [/settings|control panel|config/i, 'gear'],
  [/notepad|word|text|note|docs?\b|pdf/i, 'file'],
  [/music|spotify|player|vlc|media/i, 'music'],
  [/discord|teams|slack|chat|telegram|whatsapp/i, 'chat'],
  [/wifi|network/i, 'wifi'],
];

function iconFor(app: InstalledAppItem): IconName {
  return ICON_RULES.find(([re]) => re.test(app.name))?.[1] ?? 'window';
}

export const Apps: React.FC<AppsProps> = ({ apps: initialApps, searchRef, toast }) => {
  const { settings, updateSettings } = useSettings();
  const [apps, setApps] = useState(initialApps);
  const [scanning, setScanning] = useState(false);
  useEffect(() => setApps(initialApps), [initialApps]);
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const favorites = settings.favoriteApps;
  const pinned = settings.pinnedApps ?? [];

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of apps) {
      if (a.category) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
    }
    const top = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
    return ['All', 'Favorites', ...top];
  }, [apps]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = apps.filter((a) => {
      const inCat =
        category === 'All' ||
        (category === 'Favorites' ? favorites.includes(a.id) : a.category === category);
      if (!inCat) return false;
      return !q || `${a.name} ${a.description ?? ''} ${a.category}`.toLowerCase().includes(q);
    });
    return matches.sort(
      (a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)),
    );
  }, [apps, category, query, favorites]);

  const launch = async (app: InstalledAppItem) => {
    toast(`Launching ${app.name}…`);
    try {
      const ok = await launchApp(app.path);
      if (!ok) toast(`Could not launch ${app.name}`);
    } catch (err) {
      console.warn('[aurora] app launch failed', err);
      toast(`Could not launch ${app.name}`);
    }
  };

  const toggleFavorite = (id: string) => {
    updateSettings({
      favoriteApps: favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id],
    });
  };

  const rescan = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      setApps(await getInstalledApps(true));
      toast('App list refreshed');
    } catch (err) {
      console.warn('[aurora] app rescan failed', err);
      toast('Could not rescan apps');
    } finally {
      setScanning(false);
    }
  };

  const browse = async () => {
    try {
      const file = await pickExecutable();
      if (!file) return;
      const base = file.split(/[\\/]/).pop() || file;
      const name = base.replace(/\.[^/.]+$/, '');
      await launch({
        id: `custom-${name.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`,
        name,
        path: file,
        category: 'Custom',
      });
    } catch (err) {
      console.warn('[aurora] executable picker failed', err);
      toast('Could not open the file picker');
    }
  };

  const togglePin = (app: InstalledAppItem) => {
    if (pinned.includes(app.id)) {
      updateSettings({ pinnedApps: pinned.map((id) => (id === app.id ? '' : id)) });
      toast(`Unpinned ${app.name}`);
      return;
    }
    const { slots, replacedId } = placeInQuickLaunch(pinned, app.id);
    const custom = settings.customApps ?? {};
    updateSettings({
      pinnedApps: slots,
      customApps: { ...custom, [app.id]: { label: app.name, path: app.path } },
    });
    toast(
      replacedId
        ? `Pinned ${app.name} (replaced ${custom[replacedId]?.label || replacedId})`
        : `Pinned ${app.name} to Quick Launch`,
    );
  };

  return (
    <>
      <div className="au-a-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">Launcher</div>
          <div className="au-a-title">
            <h2 className="au-h-title">Apps</h2>
            <span className="au-a-count" aria-live="polite">
              {list.length} {list.length === 1 ? 'app' : 'apps'}
            </span>
          </div>
        </div>
        <div className="au-a-tools">
          <button
            type="button"
            className="au-pill ico"
            aria-label="Rescan installed apps"
            title="Rescan installed apps"
            disabled={scanning}
            onClick={() => void rescan()}
          >
            <Ic n="restart" className={scanning ? 'au-spin' : undefined} />
          </button>
          <button
            type="button"
            className="au-pill ico"
            aria-label="Browse for an executable"
            title="Browse for an executable to run"
            onClick={() => void browse()}
          >
            <Ic n="folder" />
          </button>
          <label className="au-a-search">
            <Ic n="search" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search installed apps…"
              aria-label="Search installed apps"
              autoComplete="off"
              spellCheck={false}
            />
            <kbd>/</kbd>
          </label>
        </div>
      </div>

      <div className="au-a-chips au-rise" style={rise(1)}>
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            className={`au-pill${c === category ? ' on' : ''}`}
            aria-pressed={c === category}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="au-a-grid au-scroll au-rise" style={rise(2)}>
        {list.length === 0 ? (
          <div className="au-a-empty">
            {apps.length === 0 ? 'Scanning installed apps…' : `Nothing matches “${query}”`}
          </div>
        ) : (
          list.map((app, k) => {
            const [c0, c1] = colorsFor(app.category || app.name);
            const fav = favorites.includes(app.id);
            return (
              <div
                key={app.id}
                className="au-app"
                style={{ animationDelay: `${Math.min(k, 16) * 28}ms` } as CSSProperties}
              >
                <button
                  type="button"
                  className="au-hit"
                  aria-label={`Launch ${app.name}`}
                  onClick={() => void launch(app)}
                />
                <span
                  className="ico"
                  style={{
                    background: app.icon_data_url
                      ? 'rgba(255,255,255,.12)'
                      : `linear-gradient(145deg,${c0},${c1})`,
                  }}
                >
                  {app.icon_data_url ? (
                    <img src={app.icon_data_url} alt="" />
                  ) : (
                    <Ic n={iconFor(app)} />
                  )}
                </span>
                <button
                  type="button"
                  className={`au-fav au-pin${pinned.includes(app.id) ? ' on' : ''}`}
                  aria-label={
                    pinned.includes(app.id)
                      ? `Unpin ${app.name} from Quick Launch`
                      : `Pin ${app.name} to Quick Launch`
                  }
                  aria-pressed={pinned.includes(app.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePin(app);
                  }}
                >
                  <Ic n="plus" />
                </button>
                <button
                  type="button"
                  className={`au-fav${fav ? ' on' : ''}`}
                  aria-label={
                    fav ? `Remove ${app.name} from favorites` : `Add ${app.name} to favorites`
                  }
                  aria-pressed={fav}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(app.id);
                  }}
                >
                  <Ic n="heart" />
                </button>
                <div className="nm">{app.name}</div>
                <div className="ds">{app.description || app.category || 'Application'}</div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
};
