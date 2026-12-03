export type WxArt = 'sun' | 'cloud' | 'part' | 'rain' | 'snow';

export const WX_ART: Record<WxArt, string[]> = {
  sun: [
    '    \\   /    ',
    '      .-.      ',
    '   ― (   ) ―   ',
    "      '-'      ",
    '    /   \\    ',
  ],
  cloud: [
    '               ',
    '      .--.     ',
    '   .-(    ).   ',
    '  (___.__)__)  ',
    '               ',
  ],
  part: [
    '   \\  /        ',
    '  _ /"".-.     ',
    '    \\_(   ).   ',
    '    /(___(__)  ',
    '               ',
  ],
  rain: [
    '      .--.     ',
    '   .-(    ).   ',
    '  (___.__)__)  ',
    "   ' ' ' '     ",
    "  ' ' ' '      ",
  ],
  snow: [
    '      .--.     ',
    '   .-(    ).   ',
    '  (___.__)__)  ',
    '   *  *  *     ',
    '  *  *  *      ',
  ],
};

/** Map an Open-Meteo WMO code onto one of the ASCII sketches. */
export function artFor(code: number): WxArt {
  if (code === 0) return 'sun';
  if (code === 1 || code === 2) return 'part';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  return 'cloud';
}

export type TempUnit = 'celsius' | 'fahrenheit';

export function convertTemp(value: number, from: TempUnit, to: TempUnit): number {
  if (from === to) return value;
  return from === 'celsius' ? (value * 9) / 5 + 32 : ((value - 32) * 5) / 9;
}

/** "17°" (short) or "17°C" in the requested unit. */
export function tempText(value: number, from: TempUnit, to: TempUnit, short = false): string {
  const v = Math.round(convertTemp(value, from, to));
  return `${v}${short ? '°' : to === 'fahrenheit' ? '°F' : '°C'}`;
}

const SPARK = '▁▂▃▄▅▆▇█';

/** Block-character sparkline for a series. */
export function sparkline(values: readonly number[]): string {
  if (values.length === 0) return '';
  const mx = Math.max(...values);
  const mn = Math.min(...values);
  return values
    .map((v) => SPARK[Math.min(7, Math.max(0, Math.round(((v - mn) / (mx - mn || 1)) * 7)))])
    .join('');
}

export function sparkPercent(values: readonly number[]): string {
  return values.map((v) => SPARK[Math.min(7, Math.max(0, Math.floor((v / 100) * 8)))]).join('');
}
