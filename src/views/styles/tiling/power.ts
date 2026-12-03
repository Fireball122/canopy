import type { PowerId } from './context';

export interface PowerItem {
  id: PowerId;
  glyph: string;
  label: string;
  desc: string;
  /** Seconds to wait (abortable) before the action runs. */
  delay: number;
}

export const POWER_ITEMS: PowerItem[] = [
  { id: 'lock', glyph: '⏻', label: 'lock screen', desc: 'locks the session immediately', delay: 0 },
  { id: 'sleep', glyph: '☾', label: 'sleep', desc: 'suspend to RAM', delay: 0 },
  { id: 'hibernate', glyph: '❄', label: 'hibernate', desc: 'suspend to disk', delay: 3 },
  { id: 'signout', glyph: '↪', label: 'sign out', desc: 'end the current session', delay: 3 },
  { id: 'restart', glyph: '↻', label: 'restart', desc: 'reboot now', delay: 5 },
  { id: 'shutdown', glyph: '⏼', label: 'shutdown', desc: 'power off', delay: 5 },
];
