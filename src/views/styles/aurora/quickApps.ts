import type { CanopySettings } from '../../../context/SettingsContext';
import type { InstalledAppItem } from '../../../services/hostBridge';
import type { IconName } from './icons';

export interface QuickApp {
  id: string;
  label: string;
  path: string;
  icon: IconName;
  iconUrl?: string | null;
}

export const QUICK_SLOTS = 6;

/** Same built-in ids the classic dock understands. */
const CATALOGUE: Record<string, { label: string; path: string; icon: IconName }> = {
  terminal: { label: 'Terminal', path: 'wt.exe', icon: 'terminal' },
  explorer: { label: 'Files', path: 'explorer.exe', icon: 'folder' },
  taskmgr: { label: 'Task Manager', path: 'taskmgr.exe', icon: 'cpu' },
  browser: { label: 'Browser', path: 'msedge.exe', icon: 'compass' },
  msedge: { label: 'Browser', path: 'msedge.exe', icon: 'compass' },
  code: { label: 'VS Code', path: 'code', icon: 'code' },
  notepad: { label: 'Notepad', path: 'notepad.exe', icon: 'file' },
  calc: { label: 'Calculator', path: 'calc.exe', icon: 'calc' },
  spotify: { label: 'Spotify', path: 'spotify.exe', icon: 'music' },
};

/** Resolves the pinned ids (settings.pinnedApps) into launchable entries, skipping empty slots. */
export function resolveQuickApps(
  settings: Pick<CanopySettings, 'pinnedApps' | 'customApps'>,
  installed: InstalledAppItem[],
): QuickApp[] {
  const ids = settings.pinnedApps ?? [];
  const out: QuickApp[] = [];
  for (const id of ids.slice(0, QUICK_SLOTS)) {
    if (!id || id.trim().length === 0) continue;
    const known = CATALOGUE[id];
    if (known) {
      out.push({ id, ...known });
      continue;
    }
    const custom = settings.customApps?.[id];
    const app = installed.find((a) => a.id === id);
    out.push({
      id,
      label: custom?.label || app?.name || id,
      path: custom?.path || app?.path || id,
      icon: 'window',
      iconUrl: custom?.icon_data_url ?? app?.icon_data_url ?? null,
    });
  }
  return out;
}

/**
 * Places an app into the fixed six-slot dock: the first empty slot, otherwise the last slot so the
 * other positions never renumber.
 */
export function placeInQuickLaunch(
  pinned: string[],
  appId: string,
): { slots: string[]; replacedId: string } {
  const slots = Array.from({ length: QUICK_SLOTS }, (_, i) => pinned[i] ?? '');
  const empty = slots.indexOf('');
  if (empty !== -1) {
    slots[empty] = appId;
    return { slots, replacedId: '' };
  }
  const replacedId = slots[QUICK_SLOTS - 1];
  slots[QUICK_SLOTS - 1] = appId;
  return { slots, replacedId };
}
