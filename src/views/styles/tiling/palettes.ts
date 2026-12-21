export type NamedColor = 'red' | 'peach' | 'yellow' | 'green' | 'teal' | 'blue' | 'mauve' | 'pink';
export type PaletteKey = 'mocha' | 'latte' | 'gruvbox' | 'nord' | 'forest';
export type AccentChoice = 'auto' | NamedColor | 'album' | 'wall' | 'custom';

export interface Palette {
  label: string;
  light: boolean;
  crust: string;
  mantle: string;
  base: string;
  s0: string;
  s1: string;
  line: string;
  text: string;
  sub: string;
  dim: string;
  /** Default accent (a key of `c`). */
  acc: NamedColor;
  c: Record<NamedColor, string>;
}

export const PAL: Record<PaletteKey, Palette> = {
  mocha: {
    label: 'mocha',
    light: false,
    crust: '#11111b',
    mantle: '#181825',
    base: '#1e1e2e',
    s0: '#313244',
    s1: '#45475a',
    line: '#45475a',
    text: '#cdd6f4',
    sub: '#a6adc8',
    dim: '#8a8fa8',
    acc: 'mauve',
    c: {
      red: '#f38ba8',
      peach: '#fab387',
      yellow: '#f9e2af',
      green: '#a6e3a1',
      teal: '#94e2d5',
      blue: '#89b4fa',
      mauve: '#cba6f7',
      pink: '#f5c2e7',
    },
  },
  latte: {
    label: 'latte',
    light: true,
    // Darker than stock Catppuccin Latte: these hues are drawn as 10-12px text here (4.5:1 minimum).
    crust: '#dce0e8',
    mantle: '#e6e9ef',
    base: '#eff1f5',
    s0: '#ccd0da',
    s1: '#bcc0cc',
    line: '#acb0be',
    text: '#4c4f69',
    sub: '#4e5168',
    dim: '#585b71',
    acc: 'mauve',
    c: {
      red: '#d20f39',
      peach: '#b03c04',
      yellow: '#875600',
      green: '#2b7320',
      teal: '#0c6b70',
      blue: '#1e66f5',
      mauve: '#8839ef',
      pink: '#ad3389',
    },
  },
  gruvbox: {
    label: 'gruvbox',
    light: false,
    crust: '#1b1d1e',
    mantle: '#1d2021',
    base: '#282828',
    s0: '#3c3836',
    s1: '#504945',
    line: '#5a524b',
    text: '#ebdbb2',
    sub: '#bdae93',
    dim: '#a09282',
    acc: 'yellow',
    c: {
      red: '#fb4934',
      peach: '#fe8019',
      yellow: '#fabd2f',
      green: '#b8bb26',
      teal: '#8ec07c',
      blue: '#83a598',
      mauve: '#b16286',
      pink: '#d3869b',
    },
  },
  nord: {
    label: 'nord',
    light: false,
    crust: '#242933',
    mantle: '#2b303b',
    base: '#2e3440',
    s0: '#3b4252',
    s1: '#434c5e',
    line: '#4c566a',
    text: '#d8dee9',
    sub: '#aab3c5',
    dim: '#94a1b9',
    acc: 'blue',
    c: {
      red: '#bf616a',
      peach: '#d08770',
      yellow: '#ebcb8b',
      green: '#a3be8c',
      teal: '#8fbcbb',
      blue: '#88c0d0',
      mauve: '#b48ead',
      pink: '#d6a5c6',
    },
  },
  forest: {
    label: 'forest',
    light: false,
    crust: '#0b110d',
    mantle: '#0f1711',
    base: '#111913',
    s0: '#1a261d',
    s1: '#243628',
    line: '#2f4634',
    text: '#f5efe6',
    sub: '#b8c7b3',
    dim: '#7a8e77',
    acc: 'green',
    c: {
      red: '#d9604f',
      peach: '#e07a5f',
      yellow: '#e9c46a',
      green: '#74a86c',
      teal: '#5fb3a1',
      blue: '#6fb3c9',
      mauve: '#b39ddb',
      pink: '#e5a0b8',
    },
  },
};

export const PALETTE_KEYS = Object.keys(PAL) as PaletteKey[];
export const ACCENT_KEYS: NamedColor[] = [
  'red',
  'peach',
  'yellow',
  'green',
  'teal',
  'blue',
  'mauve',
  'pink',
];

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export function hex2rgb(h: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

export function rgb2hex(a: ArrayLike<number>): string {
  let out = '#';
  for (let i = 0; i < 3; i++) {
    out += Math.round(clamp(a[i], 0, 255))
      .toString(16)
      .padStart(2, '0');
  }
  return out;
}

export function mixHex(a: string, b: string, t: number): string {
  const A = hex2rgb(a);
  const B = hex2rgb(b);
  return rgb2hex(A.map((v, i) => v + (B[i] - v) * t));
}

export function luminance(h: string): number {
  const [r, g, b] = hex2rgb(h);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export interface AccentSources {
  album: readonly string[];
  wall: readonly string[];
  custom: string;
}

type Hsl = [h: number, s: number, l: number];

function rgb2hsl(hex: string): Hsl {
  const [r, g, b] = hex2rgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h: number;
  if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hsl2hex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgb2hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/**
 * Re-tint a palette from an image's dominant colours. The base palette keeps deciding light vs
 * dark and the overall contrast ladder; every surface, text and status colour is pulled toward
 * the image's most vivid hue so the whole shell visibly adapts, not just one accent swatch.
 */
function adaptPalette(base: Palette, colors: readonly string[]): { pal: Palette; accent: string } {
  let best = colors[0];
  let bestScore = -1;
  for (const c of colors) {
    const [, s, l] = rgb2hsl(c);
    const score = s * (1 - Math.abs(l - 0.5) * 1.2);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  const [h, s] = rgb2hsl(best);
  const light = base.light;
  const accentS = s < 0.08 ? s : clamp(s, 0.42, 0.85);
  const accent = light ? hsl2hex(h, accentS, 0.32) : hsl2hex(h, accentS, 0.7);
  const tint = clamp(s * 0.5, 0.06, 0.3);
  const surf = (l: number, k = 1) => hsl2hex(h, tint * k, l);
  const c = { ...base.c };
  for (const key of ACCENT_KEYS) c[key] = mixHex(base.c[key], accent, 0.14);
  const pal: Palette = light
    ? {
        ...base,
        crust: surf(0.86),
        mantle: surf(0.9),
        base: surf(0.94),
        s0: surf(0.83),
        s1: surf(0.78),
        line: surf(0.7),
        text: surf(0.2, 0.9),
        sub: surf(0.3, 0.8),
        dim: surf(0.37, 0.7),
        c,
      }
    : {
        ...base,
        crust: surf(0.055),
        mantle: surf(0.08),
        base: surf(0.105),
        s0: surf(0.165),
        s1: surf(0.22),
        line: surf(0.28),
        text: surf(0.9, 0.8),
        sub: surf(0.72, 0.7),
        dim: surf(0.6, 0.6),
        c,
      };
  return { pal, accent };
}

export interface ResolvedTheme {
  pal: Palette;
  accent: string;
  /** True when album / wallpaper colours are actually driving the theme right now. */
  adaptive: boolean;
}

/** Resolve the effective palette + accent colour (hex) for a palette key + accent choice. */
export function resolveTheme(
  paletteKey: PaletteKey,
  choice: AccentChoice,
  src: AccentSources,
): ResolvedTheme {
  const P = PAL[paletteKey];
  if (choice === 'album' || choice === 'wall') {
    const colors = choice === 'album' ? src.album : src.wall;
    if (colors.length > 0) return { ...adaptPalette(P, colors), adaptive: true };
  }
  let accent = P.c[P.acc];
  if (choice === 'custom') {
    accent = P.light ? mixHex(src.custom, '#000000', 0.32) : src.custom;
  } else if (choice !== 'auto' && choice !== 'album' && choice !== 'wall') {
    accent = P.c[choice];
  }
  return { pal: P, accent, adaptive: false };
}

/** CSS custom properties for the root element of the tiling shell. */
export function themeVars(P: Palette, accent: string): Record<string, string> {
  return {
    '--crust': P.crust,
    '--mantle': P.mantle,
    '--base': P.base,
    '--s0': P.s0,
    '--s1': P.s1,
    '--line': P.line,
    '--text': P.text,
    '--sub': P.sub,
    '--dim': P.dim,
    '--red': P.c.red,
    '--peach': P.c.peach,
    '--yellow': P.c.yellow,
    '--green': P.c.green,
    '--teal': P.c.teal,
    '--blue': P.c.blue,
    '--mauve': P.c.mauve,
    '--pink': P.c.pink,
    '--accent': accent,
    '--on-accent': luminance(accent) > 0.52 ? '#0c0f0d' : '#fbfbfb',
  };
}

/** Palette colours used by canvas drawing (canvas cannot read CSS variables directly). */
export interface CanvasColors {
  acc: string;
  peach: string;
  red: string;
  blue: string;
  green: string;
  yellow: string;
  mauve: string;
  text: string;
  dim: string;
  line: string;
  sub: string;
}

export function canvasColors(P: Palette, accent: string): CanvasColors {
  return {
    acc: accent,
    peach: P.c.peach,
    red: P.c.red,
    blue: P.c.blue,
    green: P.c.green,
    yellow: P.c.yellow,
    mauve: P.c.mauve,
    text: P.text,
    dim: P.dim,
    line: P.line,
    sub: P.sub,
  };
}
