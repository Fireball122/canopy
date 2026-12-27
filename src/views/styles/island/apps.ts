import { type InstalledAppItem, launchApp, setDropdownOpen } from '../../../services/hostBridge';
import type { IconName } from './icons';
import { warn } from './model';
import { errText, type Notify, reportFail } from './notices';

export interface QuickApp {
  id: string;
  label: string;
  icon: IconName;
  path: string;
  iconUrl?: string | null;
}

/** Same pinned-app catalogue the classic dashboard resolves ids against. */
const CATALOGUE: Record<string, { label: string; icon: IconName; path: string }> = {
  terminal: { label: 'Terminal', icon: 'terminal', path: 'wt.exe' },
  explorer: { label: 'Files', icon: 'folder', path: 'explorer.exe' },
  taskmgr: { label: 'Task Manager', icon: 'cpu', path: 'taskmgr.exe' },
  browser: { label: 'Browser', icon: 'compass', path: 'msedge.exe' },
  msedge: { label: 'Browser', icon: 'compass', path: 'msedge.exe' },
  code: { label: 'VS Code', icon: 'code', path: 'code' },
  notepad: { label: 'Notepad', icon: 'file', path: 'notepad.exe' },
  calc: { label: 'Calculator', icon: 'calc', path: 'calc.exe' },
  spotify: { label: 'Spotify', icon: 'music', path: 'spotify.exe' },
};

interface CustomApp {
  label: string;
  path: string;
  icon_data_url?: string | null;
}

export function resolveQuickApps(
  pinned: readonly string[],
  custom: Record<string, CustomApp> | undefined,
  limit: number,
): QuickApp[] {
  const out: QuickApp[] = [];
  for (const id of pinned) {
    if (!id.trim() || out.length >= limit) continue;
    const known = CATALOGUE[id];
    if (known) {
      out.push({ id, ...known });
      continue;
    }
    const entry = custom?.[id];
    out.push({
      id,
      label: entry?.label || id,
      icon: 'app',
      path: entry?.path || id,
      iconUrl: entry?.icon_data_url,
    });
  }
  return out;
}

const ICON_RULES: Array<[RegExp, IconName]> = [
  [/terminal|powershell|cmd|command|shell|bash|wsl/, 'terminal'],
  [/explorer|files?|folder/, 'folder'],
  [/task ?manager|taskmgr|monitor|resource/, 'cpu'],
  [/brave|chrome|edge|firefox|opera|vivaldi|browser/, 'compass'],
  [/code|studio|editor|idea|rider|devenv|git/, 'code'],
  [/notepad|word|text|note|docs?/, 'file'],
  [/calc/, 'calc'],
  [/paint|photo|gimp|creative|design|figma|blender|image/, 'palette'],
  [/snip|screenshot|capture/, 'scissors'],
  [/settings|setting|configuration/, 'sliders'],
  [/control panel|tool|utility|wrench/, 'wrench'],
  [/spotify|music|player|media|vlc|audio/, 'music'],
  [/wifi|network|bluetooth/, 'wifi'],
  [/mail|chat|discord|slack|teams|message/, 'msg'],
];

export function appIconName(
  app: Pick<InstalledAppItem, 'id' | 'name' | 'category' | 'path'>,
): IconName {
  // A Store app's "shell:AppsFolder\..." target would otherwise match the terminal rule.
  const path = app.path.startsWith('shell:') ? '' : app.path;
  const key = `${app.id} ${app.name} ${path} ${app.category}`.toLowerCase();
  for (const [rule, icon] of ICON_RULES) {
    if (rule.test(key)) return icon;
  }
  return 'window';
}

/** Launch through the host, announcing it with a droplet; optionally dismiss the panel after. */
export async function launchWithDroplet(
  target: { path: string; label: string; sub: string; icon: IconName },
  notify: Notify,
  closePanel: boolean,
): Promise<void> {
  notify({
    type: 'info',
    title: `Launching ${target.label}`,
    sub: target.sub,
    tag: 'Opening',
    color: 'var(--accent)',
    icon: target.icon,
  });
  try {
    const ok = await launchApp(target.path);
    if (!ok) {
      notify({
        type: 'info',
        title: `Couldn't launch ${target.label}`,
        sub: 'The host rejected the request',
        tag: 'Error',
        color: '#e0524f',
        icon: target.icon,
      });
      return;
    }
    if (closePanel) window.setTimeout(() => void setDropdownOpen(false), 650);
  } catch (err) {
    warn(`launching ${target.label} failed`, err);
    reportFail(notify, `Couldn't launch ${target.label}`, errText(err), target.icon);
  }
}

/** Quick-launch slots, matching the classic dock and the Settings slot editor. */
export const QUICK_SLOTS = 6;

/** Slot array padded to `QUICK_SLOTS` (empty string = free slot). */
export function toSlots(pinned: readonly string[] | undefined): string[] {
  return Array.from({ length: QUICK_SLOTS }, (_, i) => pinned?.[i] ?? '');
}

/** Pins `id` into the first free slot, or returns null when every slot is taken. */
export function pinToFirstFreeSlot(pinned: readonly string[] | undefined, id: string) {
  const slots = toSlots(pinned);
  const free = slots.findIndex((s) => !s.trim());
  if (free < 0) return null;
  slots[free] = id;
  return slots;
}

/** Clears every slot holding `id`. */
export function unpin(pinned: readonly string[] | undefined, id: string): string[] {
  return toSlots(pinned).map((s) => (s === id ? '' : s));
}
