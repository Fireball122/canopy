import type React from 'react';
import { useMemo } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import type { InstalledAppItem } from '../../../../services/hostBridge';
import { filterApps, resolveApp, runningIds } from '../appModel';
import { useActions, useData, useMeta } from '../context';
import { AppGlyph } from './shared';

export function appCategories(apps: readonly InstalledAppItem[]): string[] {
  const set = new Set(apps.map((a) => a.category.toLowerCase()).filter(Boolean));
  return ['all', ...[...set].sort()];
}

export const SearchPane: React.FC = () => {
  const { installedApps } = useData();
  const { prefs, appQuery } = useMeta();
  const a = useActions();
  const list = useMemo(
    () => filterApps(installedApps, prefs.appcat, appQuery),
    [installedApps, prefs.appcat, appQuery],
  );
  const cats = useMemo(() => appCategories(installedApps), [installedApps]);
  const cycle = (step: number) => {
    const i = Math.max(0, cats.indexOf(prefs.appcat));
    a.setPref('appcat', cats[(i + step + cats.length) % cats.length]);
  };
  return (
    <div className="row apps-bar">
      <div className="srch f1">
        <span className="pr">❯</span>
        <input
          data-tl-appq=""
          aria-label="Search installed apps"
          placeholder="search apps…  ( / )"
          spellCheck={false}
          autoComplete="off"
          value={appQuery}
          onChange={(e) => a.setAppQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (list[0]) a.launch(list[0]);
            }
          }}
        />
      </div>
      <button
        type="button"
        tabIndex={-1}
        className="chip it cat-cycle"
        title="category — click to cycle, right-click for previous"
        aria-label={`Category: ${prefs.appcat}. Click to change.`}
        onClick={() => cycle(1)}
        onContextMenu={(e) => {
          e.preventDefault();
          cycle(-1);
        }}
      >
        <span className="dim">type</span> {prefs.appcat} <span className="dim">⇅</span>
      </button>
      <span className="cnt" aria-live="polite">
        {list.length === installedApps.length
          ? `${list.length} apps`
          : `${list.length}/${installedApps.length}`}
      </span>
    </div>
  );
};

export const AppListPane: React.FC = () => {
  const { installedApps, stats } = useData();
  const { prefs, appQuery, pinnedIds } = useMeta();
  const a = useActions();
  const list = useMemo(
    () => filterApps(installedApps, prefs.appcat, appQuery),
    [installedApps, prefs.appcat, appQuery],
  );
  const running = useMemo(
    () => runningIds(installedApps, stats.top_processes),
    [installedApps, stats.top_processes],
  );
  if (list.length === 0) {
    return <div className="empty">no apps match — try : to open the palette</div>;
  }
  return (
    <div className="apps">
      {list.map((app) => {
        const pinned = pinnedIds.includes(app.id);
        return (
          <div key={app.id} className={`app it${running.has(app.id) ? ' run' : ''}`}>
            <button
              type="button"
              className="app-hit"
              tabIndex={-1}
              data-hit=""
              aria-label={`Launch ${app.name}`}
              onClick={() => a.launch(app)}
            />
            <div className="gl">
              <AppGlyph app={app} />
            </div>
            <div className="an">{app.name}</div>
            <div className="tg2">
              <span className="tag">{app.category.toLowerCase()}</span>
              <button
                type="button"
                tabIndex={-1}
                className={`heart${pinned ? ' on' : ''}`}
                aria-label={pinned ? `Unpin ${app.name}` : `Pin ${app.name}`}
                aria-pressed={pinned}
                onClick={() => a.togglePin(app)}
              >
                {pinned ? '♥' : '♡'}
              </button>
            </div>
            <div className="ad">{app.description ?? app.path}</div>
          </div>
        );
      })}
    </div>
  );
};

const SideItem: React.FC<{ app: InstalledAppItem; trailing?: string }> = ({ app, trailing }) => {
  const a = useActions();
  return (
    <button type="button" tabIndex={-1} className="li" onClick={() => a.launch(app)}>
      <span className="g">
        <AppGlyph app={app} />
      </span>
      <span>{app.name}</span>
      <span className="t">{trailing ?? ''}</span>
    </button>
  );
};

export const SessionPane: React.FC = () => {
  const { installedApps, stats } = useData();
  const { recent, pinnedIds } = useMeta();
  const { settings } = useSettings();
  const running = useMemo(
    () => runningIds(installedApps, stats.top_processes),
    [installedApps, stats.top_processes],
  );
  const runApps = installedApps.filter((x) => running.has(x.id));
  const recentApps = recent
    .map((id) => resolveApp(id, installedApps, settings.customApps))
    .filter((x): x is InstalledAppItem => x !== null)
    .slice(0, 4);
  const pinApps = pinnedIds
    .map((id) => resolveApp(id, installedApps, settings.customApps))
    .filter((x): x is InstalledAppItem => x !== null);
  return (
    <div className="side-list col" style={{ height: '100%' }}>
      <div
        className="lbl"
        style={{ marginBottom: 3 }}
        title="Installed apps among the 5 busiest processes"
      >
        busy now
      </div>
      <div>
        {runApps.length > 0 ? (
          runApps.map((app) => <SideItem key={app.id} app={app} trailing="●" />)
        ) : (
          <span className="dim">none in top processes</span>
        )}
      </div>
      <div className="hr" />
      <div className="lbl" style={{ marginBottom: 3 }}>
        recent
      </div>
      <div>
        {recentApps.length > 0 ? (
          recentApps.map((app) => <SideItem key={app.id} app={app} />)
        ) : (
          <span className="dim">nothing launched yet</span>
        )}
      </div>
      <div className="hr" />
      <div className="lbl" style={{ marginBottom: 3 }}>
        pinned (♥)
      </div>
      <div>
        {pinApps.length > 0 ? (
          pinApps.map((app) => <SideItem key={app.id} app={app} />)
        ) : (
          <span className="dim">none — press ♡</span>
        )}
      </div>
    </div>
  );
};
