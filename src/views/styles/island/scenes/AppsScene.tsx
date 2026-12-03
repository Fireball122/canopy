import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import type { InstalledAppItem } from '../../../../services/hostBridge';
import { appIconName, launchWithDroplet } from '../apps';
import { useIsland } from '../context';
import { Icon } from '../icons';
import type { CssVars } from '../model';

interface SceneProps {
  active: boolean;
}

const MAX_PILLS = 7;

export const AppsScene = ({ active }: SceneProps) => {
  const { settings, updateSettings } = useSettings();
  const { data, notify, searchTick } = useIsland();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [launching, setLaunching] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const handledTick = useRef(searchTick);

  const apps = data.installedApps;
  const favorites = settings.favoriteApps ?? [];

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
            <b>No apps match “{query.trim()}”</b>
            <span>Try another name or category</span>
          </div>
        ) : (
          list.map((app, i) => {
            const fav = favorites.includes(app.id);
            const style: CssVars = { '--i': Math.min(i, 14) };
            return (
              <div
                key={app.id}
                className={`card app hov${launching === app.id ? ' launch' : ''}`}
                style={style}
                role="button"
                tabIndex={0}
                onClick={() => launch(app)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') launch(app);
                }}
              >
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
                <button
                  type="button"
                  className={`fav${fav ? ' on' : ''}`}
                  aria-label={fav ? `Remove ${app.name} from favourites` : `Favourite ${app.name}`}
                  aria-pressed={fav}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(app.id);
                  }}
                >
                  <Icon name="heart" size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
