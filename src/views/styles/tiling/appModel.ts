import type { CanopySettings } from '../../../context/SettingsContext';
import type { InstalledAppItem, SystemStats } from '../../../services/hostBridge';
import { fileStem, fuzzy } from './util';

/** Same quick-launch aliases the classic dashboard understands. */
const CATALOGUE: Record<string, { name: string; path: string }> = {
  terminal: { name: 'Terminal', path: 'wt.exe' },
  explorer: { name: 'Files', path: 'explorer.exe' },
  taskmgr: { name: 'Task Manager', path: 'taskmgr.exe' },
  browser: { name: 'Browser', path: 'msedge.exe' },
  msedge: { name: 'Edge', path: 'msedge.exe' },
  code: { name: 'VS Code', path: 'code' },
  notepad: { name: 'Notepad', path: 'notepad.exe' },
  calc: { name: 'Calculator', path: 'calc.exe' },
  spotify: { name: 'Spotify', path: 'spotify.exe' },
};

export function resolveApp(
  id: string,
  installed: readonly InstalledAppItem[],
  custom: CanopySettings['customApps'],
): InstalledAppItem | null {
  const hit = installed.find((a) => a.id === id);
  if (hit) return hit;
  const c = custom?.[id];
  if (c) {
    return { id, name: c.label, category: 'custom', path: c.path, icon_data_url: c.icon_data_url };
  }
  const cat = CATALOGUE[id];
  if (cat) return { id, name: cat.name, category: 'system', path: cat.path };
  return null;
}

export function launchTarget(app: InstalledAppItem): string {
  return app.path || app.name;
}

/** Heuristic "is this app running": its exe stem matches one of the busiest processes. */
export function runningIds(
  apps: readonly InstalledAppItem[],
  procs: SystemStats['top_processes'],
): Set<string> {
  const names = new Set(procs.map((p) => fileStem(p.name)));
  const out = new Set<string>();
  for (const a of apps) {
    const stem = fileStem(a.path || a.name);
    if (stem && names.has(stem)) out.add(a.id);
  }
  return out;
}

/**
 * Category + free-text filter used by the apps workspace, palette hints and Enter-to-launch.
 * Favourites float to the top (same as the classic Apps page); category "favorites" shows only them.
 */
export function filterApps(
  apps: readonly InstalledAppItem[],
  category: string,
  query: string,
  favorites: readonly string[] = [],
): InstalledAppItem[] {
  const q = query.trim().toLowerCase();
  const out = apps.filter((a) => {
    if (category === 'favorites') {
      if (!favorites.includes(a.id)) return false;
    } else if (category !== 'all' && a.category.toLowerCase() !== category) return false;
    if (!q) return true;
    const hay = `${a.name} ${a.description ?? ''} ${a.category}`.toLowerCase();
    return hay.includes(q) || fuzzy(q, a.name) !== null;
  });
  if (favorites.length === 0 || category === 'favorites') return out;
  return [
    ...out.filter((a) => favorites.includes(a.id)),
    ...out.filter((a) => !favorites.includes(a.id)),
  ];
}

export const DOCK_SLOTS = 6;

/** The occupied Quick Launch slots, resolved to apps, in slot order (F1…F6). */
export function dockApps(
  pinned: readonly string[],
  installed: readonly InstalledAppItem[],
  custom: CanopySettings['customApps'],
): InstalledAppItem[] {
  const out: InstalledAppItem[] = [];
  for (const id of pinned.slice(0, DOCK_SLOTS)) {
    const app = id ? resolveApp(id, installed, custom) : null;
    if (app) out.push(app);
  }
  return out;
}

/** First empty slot of the fixed six-slot dock, else the last slot (same rule as the classic app). */
export function placeInDock(
  pinned: readonly string[],
  id: string,
): { slots: string[]; replaced: string } {
  const slots = Array.from({ length: DOCK_SLOTS }, (_, i) => pinned[i] ?? '');
  const empty = slots.indexOf('');
  if (empty !== -1) {
    slots[empty] = id;
    return { slots, replaced: '' };
  }
  const replaced = slots[DOCK_SLOTS - 1];
  slots[DOCK_SLOTS - 1] = id;
  return { slots, replaced };
}

/** Apps the user added through "browse…" (they have no installer entry). */
export function customAppItems(
  custom: CanopySettings['customApps'],
  installed: readonly InstalledAppItem[],
): InstalledAppItem[] {
  return Object.entries(custom ?? {})
    .filter(([id]) => id.startsWith('custom-') && !installed.some((a) => a.id === id))
    .map(([id, c]) => ({
      id,
      name: c.label,
      category: 'custom',
      path: c.path,
      icon_data_url: c.icon_data_url,
    }));
}
