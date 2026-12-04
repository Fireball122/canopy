import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  getInstalledApps,
  type InstalledAppItem,
  pickExecutable,
} from '../../../../services/hostBridge';
import { appIconName, launchWithDroplet, pinToFirstFreeSlot, toSlots, unpin } from '../apps';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { type CssVars, warn } from '../model';
import { errText, reportFail, reportOk } from '../notices';

interface SceneProps {
  active: boolean;
}

const MAX_PILLS = 7;
const CUSTOM = 'Custom';

export const AppsScene = ({ active }: SceneProps) => {
  const { settings, updateSettings } = useSettings();
  const { data, notify, searchTick } = useIsland();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [launching, setLaunching] = useState<string | null>(null);
  const [rescanned, setRescanned] = useState<InstalledAppItem[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const handledTick = useRef(searchTick);

  const favorites = settings.favoriteApps ?? [];
  const pinned = settings.pinnedApps ?? [];
  const customApps = settings.customApps;

  // Installed apps plus the user's own executables (same `customApps` store the dock uses).
  const apps = useMemo(() => {
    const installed = rescanned ?? data.installedApps;
    const known = new Set(installed.map((a) => a.id));
    const custom: InstalledAppItem[] = Object.entries(customApps ?? {})
      .filter(([id]) => id.startsWith('custom-') && !known.has(id))
      .map(([id, c]) => ({
        id,
        name: c.label,
        path: c.path,
        category: CUSTOM,
        description: c.path,
        icon_data_url: c.icon_data_url,
      }));
    return [...installed, ...custom];
  }, [rescanned, data.installedApps, customApps]);

  // `/` anywhere focuses the search box.
  useEffect(() => {
    if (!active || searchTick === handledTick.current) return;
    handledTick.current = searchTick;
    const id = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 60);
    return () => window.clearTimeout(id);
  }, [active, searchTick]);

  const pills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of apps) {
      const c = app.category?.trim();
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    const top = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_PILLS - 1 - (favorites.length > 0 ? 1 : 0))
      .map(([name]) => name);
    if (counts.has(CUSTOM) && !top.includes(CUSTOM)) top.push(CUSTOM);
    return ['All', ...(favorites.length > 0 ? ['Favorites'] : []), ...top];
  }, [apps, favorites.length]);
  const activeFilter = pills.includes(filter) ? filter : 'All';

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = apps.filter((app) => {
      if (activeFilter === 'Favorites' && !favorites.includes(app.id)) return false;
      if (
        activeFilter !== 'All' &&
        activeFilter !== 'Favorites' &&
        app.category?.toLowerCase() !== activeFilter.toLowerCase()
      ) {
        return false;
      }
      return !q || `${app.name} ${app.description ?? ''} ${app.category}`.toLowerCase().includes(q);
    });
    return matches.sort(
      (a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)),
    );
  }, [apps, query, activeFilter, favorites]);

  const toggleFavorite = (id: string) => {
    updateSettings({
      favoriteApps: favorites.includes(id) ? favorites.filter((f) => f !== id) : [id, ...favorites],
    });
  };

  const togglePin = (app: InstalledAppItem) => {
    if (pinned.includes(app.id)) {
      updateSettings({ pinnedApps: unpin(pinned, app.id) });
      reportOk(notify, 'Unpinned', app.name, 'Quick launch', 'pin');
      return;
    }
    const slots = pinToFirstFreeSlot(pinned, app.id);
    if (!slots) {
      reportFail(notify, 'Quick launch is full', 'Unpin an app to free a slot', 'pin');
      return;
    }
    updateSettings({
      pinnedApps: slots,
      customApps: {
        ...(customApps ?? {}),
        [app.id]: {
          label: app.name,
          path: app.path || app.name,
          icon_data_url: app.icon_data_url ?? null,
        },
      },
    });
    reportOk(notify, 'Pinned to Quick launch', app.name, 'Pinned', 'pin');
  };

  const removeCustom = (app: InstalledAppItem) => {
    const { [app.id]: _removed, ...rest } = customApps ?? {};
    updateSettings({
      customApps: rest,
      pinnedApps: unpin(pinned, app.id),
      favoriteApps: favorites.filter((f) => f !== app.id),
    });
    reportOk(notify, 'Removed', app.name, CUSTOM, 'trash');
  };

  const addCustom = async () => {
    try {
      const file = await pickExecutable();
      if (!file) return; // cancelled
      const base = file.split(/[\\/]/).pop() || file;
      const label = base.replace(/\.[^/.]+$/, '') || base;
      const id = `custom-${label.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`;
      updateSettings({
        customApps: { ...(customApps ?? {}), [id]: { label, path: file, icon_data_url: null } },
      });
      setFilter(CUSTOM);
      reportOk(notify, `Added ${label}`, 'Pin it to put it in Quick launch', CUSTOM, 'plus');
    } catch (err) {
      warn('could not pick an executable', err);
      reportFail(notify, "Couldn't add the app", errText(err), 'app');
    }
  };

  const rescan = async () => {
    setScanning(true);
    try {
      setRescanned(await getInstalledApps(true));
    } catch (err) {
      warn('could not rescan installed apps', err);
      reportFail(notify, "Couldn't rescan apps", errText(err), 'refresh');
    } finally {
      setScanning(false);
    }
  };

  const launch = (app: InstalledAppItem) => {
    setLaunching(app.id);
    window.setTimeout(() => setLaunching((cur) => (cur === app.id ? null : cur)), 650);
    void launchWithDroplet(
      {
        path: app.path || app.name,
        label: app.name,
        sub: app.description || app.category,
        icon: appIconName(app),
      },
      notify,
      true,
    );
  };

  return (
    <div className="apps">
      <div className="a-top">
        <label className="search">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search installed Windows apps & tools…"
            autoComplete="off"
            spellCheck={false}
            aria-label="Search apps"
          />
          <kbd>/</kbd>
        </label>
        <button
          type="button"
          className="rbtn sm"
          aria-label="Add an app from disk"
          title="Add an app (browse for an .exe)"
          onClick={() => void addCustom()}
        >
          <Icon name="plus" size={14} />
        </button>
        <button
          type="button"
          className="rbtn sm"
          aria-label="Rescan installed apps"
          title="Rescan installed apps"
          disabled={scanning}
          onClick={() => void rescan()}
        >
          <Icon name="refresh" size={14} className={scanning ? 'spin' : undefined} />
        </button>
        <span className="cnt">
          {list.length} {list.length === 1 ? 'app' : 'apps'}
        </span>
      </div>
      <div className="fl">
        {pills.map((name) => (
          <button
            type="button"
            key={name}
            className={name === activeFilter ? 'on' : undefined}
            aria-pressed={name === activeFilter}
            onClick={() => setFilter(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="a-grid">
        {list.length === 0 ? (
          <div className="empty">
            <Icon name="search" size={28} />
            <b>{query.trim() ? `No apps match “${query.trim()}”` : 'No apps found'}</b>
            <span>
              {query.trim() ? 'Try another name or category' : 'Rescan or add one from disk'}
            </span>
          </div>
        ) : (
          list.map((app, i) => {
            const fav = favorites.includes(app.id);
            const pin = toSlots(pinned).includes(app.id);
            const custom = app.category === CUSTOM && app.id.startsWith('custom-');
            const style: CssVars = { '--i': Math.min(i, 14) };
            return (
              <div
                key={app.id}
                className={`card app hov${launching === app.id ? ' launch' : ''}`}
                style={style}
              >
                <button
                  type="button"
                  className="hit"
                  aria-label={`Launch ${app.name}`}
                  onClick={() => launch(app)}
                />
                <div className="ai">
                  {app.icon_data_url ? (
                    <img src={app.icon_data_url} alt="" />
                  ) : (
                    <Icon name={appIconName(app)} size={18} />
                  )}
                </div>
                <div className="at">
                  <b>{app.name}</b>
                  <span>{app.description || app.category}</span>
                </div>
                <div className="acts">
                  {custom && (
                    <button
                      type="button"
                      className="ab"
                      aria-label={`Remove ${app.name}`}
                      title="Remove"
                      onClick={() => removeCustom(app)}
                    >
                      <Icon name="trash" size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={`ab pin${pin ? ' on' : ''}`}
                    aria-label={
                      pin
                        ? `Unpin ${app.name} from Quick launch`
                        : `Pin ${app.name} to Quick launch`
                    }
                    aria-pressed={pin}
                    title={pin ? 'Unpin from Quick launch' : 'Pin to Quick launch'}
                    onClick={() => togglePin(app)}
                  >
                    <Icon name="pin" size={12} />
                  </button>
                  <button
                    type="button"
                    className={`ab fav${fav ? ' on' : ''}`}
                    aria-label={
                      fav ? `Remove ${app.name} from favourites` : `Favourite ${app.name}`
                    }
                    aria-pressed={fav}
                    title={fav ? 'Remove from favourites' : 'Favourite'}
                    onClick={() => toggleFavorite(app.id)}
                  >
                    <Icon name="heart" size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
