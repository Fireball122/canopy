import type { IconName } from './icons';
import { clamp } from './storage';

export function formatRate(kbps: number): string {
  const safe = Number.isFinite(kbps) && kbps > 0 ? kbps : 0;
  if (safe >= 1024) return `${(safe / 1024).toFixed(1)} MB/s`;
  return `${safe.toFixed(safe < 10 ? 1 : 0)} KB/s`;
}

/** Log-scaled 0..1 bar fill so both a 20 KB/s trickle and a 90 MB/s burst are readable. */
export function rateFraction(kbps: number): number {
  return clamp(Math.log10(Math.max(0, kbps) + 1) / 5, 0.02, 1);
}

export function degrees(value: number | null | undefined): string {
  return value === null || value === undefined ? '--' : `${Math.round(value)}°C`;
}

/** `42%`, or `--` when there is no reading (no sample yet / no sensor). */
export function percentLabel(value: number | null | undefined): string {
  return value === null || value === undefined ? '--' : `${Math.round(value)}%`;
}

export function percent(value: number | null | undefined): string {
  return value === null || value === undefined ? '--' : `${Math.round(value)}`;
}

/** `NVIDIA GeForce RTX 4070` -> `RTX 4070`, `AMD Ryzen 7 7800X3D 8-Core Processor` -> `Ryzen 7 7800X3D`. */
export function shortDevice(name: string | null | undefined): string {
  if (!name) return '—';
  return (
    name
      .replace(/\((?:R|TM|tm)\)/g, '')
      .replace(/\b(?:NVIDIA|GeForce|AMD|Radeon|Intel|Core|Processor|CPU|Graphics)\b/gi, '')
      .replace(/\b\d+-Core\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim() || name
  );
}

export function titleCase(text: string): string {
  return text.length === 0 ? text : text[0].toUpperCase() + text.slice(1);
}

/** Stable hue (0..359) derived from a string, for tiles without a canonical colour. */
export function hueOf(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 360;
  return hash;
}

/** WMO weather code -> one of the preview's four condition glyphs. */
export function weatherGlyph(code: number): IconName {
  if (code === 0) return 'sun';
  if (code === 1 || code === 2) return 'cloudsun';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if (code === 3 || (code >= 45 && code <= 48) || (code >= 71 && code <= 77)) return 'cloud';
  if (code >= 85 && code <= 86) return 'cloud';
  return 'sun';
}
