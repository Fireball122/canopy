import type { IconName } from './icons';

/** WMO weather code → island icon (matches the codes `weather.ts` maps to conditions). */
export function weatherIcon(code: number): IconName {
  if (code === 0) return 'sun';
  if (code >= 1 && code <= 2) return 'cloudsun';
  if (code === 3) return 'cloud';
  if (code >= 45 && code <= 48) return 'fog';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) return 'snow';
  if (code >= 95 && code <= 99) return 'storm';
  return 'cloud';
}

/** Clear / partly-clear skies glow warm; everything else glows cool. */
export const isSunny = (code: number): boolean => code <= 2;
