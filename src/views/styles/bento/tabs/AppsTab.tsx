import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { getInstalledApps, type InstalledAppItem } from '../../../../services/hostBridge';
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
  const [apps, setApps] = useState<InstalledAppItem[]>(seeded);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [scanning, setScanning] = useState(false);

  useEffect(() => setApps(seeded), [seeded]);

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

  const rescan = async () => {
    setScanning(true);
    try {
      const list = await getInstalledApps(true);
      setApps(list);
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
            {apps.length === 0 ? 'No apps found yet.' : `No apps match “${query}”.`}
          </div>
        ) : (
          visible.map((app, i) => {
            const cat = categoryOf(app);
            const style: CssVars = { '--h': hueFor(cat), '--d': `${Math.min(i, 20) * 28}ms` };
            const faved = favorites.has(app.id);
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
