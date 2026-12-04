import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  getInstalledApps,
  type InstalledAppItem,
  pickExecutable,
} from '../../../../services/hostBridge';
import { useBento } from '../context';
import { hueOf, titleCase } from '../format';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { useToast } from '../toast';
import type { CssVars } from '../types';
import { Chip } from '../ui';

const CATEGORY_HUE: Record<string, number> = {
  browser: 200,
  developer: 112,
  system: 160,
  productivity: 42,
  utilities: 20,
  creative: 300,
};

const CATEGORY_ICON: Record<string, IconName> = {
  browser: 'compass',
  developer: 'code',
  system: 'gear',
  productivity: 'file',
  utilities: 'calc',
  creative: 'palette',
  games: 'gamepad',
  media: 'music',
  communication: 'headphones',
};

const MAX_CATEGORIES = 6;

const categoryOf = (app: InstalledAppItem): string => (app.category || 'Other').trim();
const hueFor = (category: string): number =>
  CATEGORY_HUE[category.toLowerCase()] ?? hueOf(category);
const iconFor = (category: string): IconName => CATEGORY_ICON[category.toLowerCase()] ?? 'apps';

export function AppsTab() {
  const { settings, updateSettings } = useSettings();
  const { launch } = useBento();
  const toast = useToast();
  const seeded = useLive((p) => p.installedApps);
  const [scanned, setScanned] = useState<InstalledAppItem[]>(seeded);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [scanning, setScanning] = useState(false);

  useEffect(() => setScanned(seeded), [seeded]);

  const pinned = useMemo(
    () => (Array.isArray(settings.pinnedApps) ? settings.pinnedApps : []),
    [settings.pinnedApps],
  );

  // Apps the user added with Browse live in settings (not in the scan), so list them as "Custom".
  const apps = useMemo(() => {
    const known = new Set(scanned.map((a) => a.id));
    const custom = Object.entries(settings.customApps ?? {})
      .filter(([id]) => id.startsWith('custom-') && !known.has(id))
      .map<InstalledAppItem>(([id, entry]) => ({
        id,
        name: entry.label,
        path: entry.path,
        category: 'Custom',
        icon_data_url: entry.icon_data_url,
      }));
    return [...scanned, ...custom];
  }, [scanned, settings.customApps]);

  const favorites = useMemo(
    () => new Set(Array.isArray(settings.favoriteApps) ? settings.favoriteApps : []),
    [settings.favoriteApps],
  );

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of apps) counts.set(categoryOf(app), (counts.get(categoryOf(app)) ?? 0) + 1);
    const top = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_CATEGORIES)
      .map(([name]) => name);
    return ['All', ...(favorites.size > 0 ? ['Favorites'] : []), ...top];
  }, [apps, favorites.size]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return apps
      .filter((app) => {
        if (category === 'Favorites') return favorites.has(app.id);
        if (category !== 'All' && categoryOf(app) !== category) return false;
        if (!needle) return true;
        return `${app.name} ${app.description ?? ''} ${categoryOf(app)}`
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id)));
  }, [apps, category, favorites, query]);

  const toggleFavorite = (id: string) => {
    const next = favorites.has(id) ? [...favorites].filter((f) => f !== id) : [id, ...favorites];
    updateSettings({ favoriteApps: next });
  };

  /** Quick Launch is a fixed six-slot dock: first free slot, else it replaces the last one. */
  const pin = (app: InstalledAppItem) => {
    const slots = Array.from({ length: 6 }, (_, i) => pinned[i] ?? '');
    const free = slots.indexOf('');
    const replaced = free === -1 ? slots[5] : '';
    slots[free === -1 ? 5 : free] = app.id;
    const custom = settings.customApps ?? {};
    updateSettings({
      pinnedApps: slots,
      customApps: {
        ...custom,
        [app.id]: { label: app.name, path: app.path, icon_data_url: app.icon_data_url },
      },
    });
    toast(
      replaced
        ? `Pinned ${app.name} (replaced ${custom[replaced]?.label ?? replaced})`
        : `Pinned ${app.name} to Quick Launch`,
      { icon: 'pin', ms: 2000 },
    );
  };

  const unpin = (app: InstalledAppItem) => {
    const slots = pinned.map((id) => (id === app.id ? '' : id));
    const { [app.id]: _removed, ...rest } = settings.customApps ?? {};
    // Browse-added entries only exist for the dock: drop the metadata with the pin.
    updateSettings(
      app.id.startsWith('custom-')
        ? { pinnedApps: slots, customApps: rest }
        : { pinnedApps: slots },
    );
    toast(`Removed ${app.name} from Quick Launch`, { icon: 'pin', ms: 1800 });
  };

  const browse = async () => {
    try {
      const path = await pickExecutable();
      if (!path) return;
      const file = path.split(/[\\/]/).pop() || path;
      const name = file.replace(/\.[^/.]+$/, '');
      const app: InstalledAppItem = {
        id: `custom-${name.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}-${Date.now().toString(36)}`,
        name,
        path,
        category: 'Custom',
      };
      launch(path, name);
      toast(`Launching ${name}…`, {
        icon: 'bolt',
        ms: 4000,
        label: 'Pin to dock',
        fn: () => pin(app),
      });
    } catch (error) {
      console.warn('[bento] executable picker failed', error);
      toast('Could not open the file picker', { icon: 'x' });
    }
  };

  const rescan = async () => {
    setScanning(true);
    try {
      const list = await getInstalledApps(true);
      setScanned(list);
      toast(`Rescanned · ${list.length} apps`, { icon: 'refresh', ms: 1600 });
    } catch (error) {
      console.warn('[bento] app rescan failed', error);
      toast('Could not rescan apps', { icon: 'x' });
    } finally {
      setScanning(false);
    }
  };

  const hub: CssVars = { '--h': 112 };

  return (
    <>
      <div className="card apps-h" style={hub}>
        <div className="apps-top">
          <label className="search">
            <Icon name="search" />
            <input
              value={query}
              placeholder="Search installed Windows apps & tools…"
              autoComplete="off"
              aria-label="Search apps"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <Chip>{visible.length} apps</Chip>
          <button
            type="button"
            className="btn sq"
            title="Browse for an app to run or pin"
            aria-label="Browse for an app"
            onClick={() => void browse()}
          >
            <Icon name="folder" />
          </button>
          <button
            type="button"
            className="btn sq"
            title="Rescan"
            aria-label="Rescan installed apps"
            disabled={scanning}
            onClick={() => void rescan()}
          >
            <Icon name="refresh" />
          </button>
        </div>
        <div className="chips">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              className={c === category ? 'cat on' : 'cat'}
              onClick={() => setCategory(c)}
            >
              {titleCase(c)}
            </button>
          ))}
        </div>
      </div>
      <div className="apps-g scroll">
        {visible.length === 0 ? (
          <div className="empty">
            {scanning
              ? 'Scanning installed apps…'
              : apps.length === 0
                ? 'No apps found yet.'
                : `No apps match “${query}”.`}
          </div>
        ) : (
          visible.map((app, i) => {
            const cat = categoryOf(app);
            const style: CssVars = { '--h': hueFor(cat), '--d': `${Math.min(i, 20) * 28}ms` };
            const faved = favorites.has(app.id);
            const isPinned = pinned.includes(app.id);
            return (
              <div key={app.id} className={query ? 'card app no-rise' : 'card app'} style={style}>
                <button
                  type="button"
                  className="app-hit"
                  aria-label={`Launch ${app.name}`}
                  onClick={() => launch(app.path || app.name, app.name, true)}
                />
                <span className="tag">{cat}</span>
                <button
                  type="button"
                  className={faved ? 'hb on' : 'hb'}
                  aria-label={faved ? `Unfavorite ${app.name}` : `Favorite ${app.name}`}
                  aria-pressed={faved}
                  onClick={() => toggleFavorite(app.id)}
                >
                  <Icon name="heart" />
                </button>
                <button
                  type="button"
                  className={isPinned ? 'pn on' : 'pn'}
                  aria-label={
                    isPinned
                      ? `Unpin ${app.name} from Quick Launch`
                      : `Pin ${app.name} to Quick Launch`
                  }
                  aria-pressed={isPinned}
                  title={isPinned ? 'Remove from Quick Launch' : 'Pin to Quick Launch'}
                  onClick={() => (isPinned ? unpin(app) : pin(app))}
                >
                  <Icon name="pin" />
                </button>
                <span className="ic">
                  {app.icon_data_url ? (
                    <img src={app.icon_data_url} alt="" className="app-img" />
                  ) : (
                    <Icon name={iconFor(cat)} />
                  )}
                </span>
                <b>{app.name}</b>
                <small>{app.description || cat}</small>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
