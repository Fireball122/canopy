/** Colour maths, album-art palette extraction and the contrast-checked Aurora theme builder. */

export type RGB = [number, number, number];
export type ThemeMode = 'dark' | 'light';

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function hexToRgb(hex: string): RGB {
  let h = hex.replace('#', '');
  if (h.length === 3) {
    h = [...h].map((c) => c + c).join('');
  }
  const n = Number.parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const css = (c: readonly number[], a?: number): string =>
  a === undefined
    ? `rgb(${Math.trunc(c[0])},${Math.trunc(c[1])},${Math.trunc(c[2])})`
    : `rgba(${Math.trunc(c[0])},${Math.trunc(c[1])},${Math.trunc(c[2])},${a})`;

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export function rgbToHsl([r0, g0, b0]: RGB): [number, number, number] {
  const r = r0 / 255;
  const g = g0 / 255;
  const b = b0 / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

export function hslToRgb([h0, s, l]: [number, number, number]): RGB {
  const h = ((h0 % 360) + 360) % 360;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

export const lum = ([r, g, b]: RGB): number => {
  const f = (v0: number) => {
    const v = v0 / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

export const contrast = (a: RGB, b: RGB): number => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** Brand fallback used when there is no artwork, or the artwork cannot be sampled. */
export const CANOPY_PALETTE: RGB[] = ['#74a86c', '#e07a5f', '#2f5d46', '#d8c9a3'].map(hexToRgb);

/**
 * Extracts four hue-distinct colours from an image. Throws a `SecurityError` when the canvas is
 * tainted (cross-origin image without CORS), so callers must catch and fall back.
 */
export function extractPalette(src: CanvasImageSource): RGB[] {
  const N = 40;
  const canvas = document.createElement('canvas');
  canvas.width = N;
  canvas.height = N;
  let d: Uint8ClampedArray;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }
    ctx.drawImage(src, 0, 0, N, N);
    d = ctx.getImageData(0, 0, N, N).data;
  } finally {
    // Drop the backing store now instead of waiting for GC; many palettes can be sampled in a row.
    canvas.width = 0;
    canvas.height = 0;
  }
  const bins = Array.from({ length: 18 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < d.length; i += 4) {
    const c: RGB = [d[i], d[i + 1], d[i + 2]];
    const [h, s, l] = rgbToHsl(c);
    if (l < 0.06 || l > 0.97) continue;
    const w = (0.12 + s) * (1 - Math.abs(l - 0.5) * 0.9);
    const bin = bins[Math.floor(h / 20) % 18];
    bin.w += w;
    bin.r += c[0] * w;
    bin.g += c[1] * w;
    bin.b += c[2] * w;
  }
  const list: RGB[] = bins
    .filter((b) => b.w > 0)
    .sort((a, b) => b.w - a.w)
    .map((b): RGB => [b.r / b.w, b.g / b.w, b.b / b.w]);
  if (list.length === 0) {
    throw new Error('Image has no usable colour information');
  }
  const out: RGB[] = [];
  const hueDist = (a: RGB, b: RGB) => {
    const dh = Math.abs(rgbToHsl(a)[0] - rgbToHsl(b)[0]);
    return Math.min(dh, 360 - dh);
  };
  for (const c of list) {
    if (out.length < 4 && out.every((o) => hueDist(o, c) >= 26)) out.push(c);
  }
  for (const c of list) {
    if (out.length < 4 && !out.includes(c)) out.push(c);
  }
  while (out.length < 4) {
    const [h, s, l] = rgbToHsl(out[out.length - 1] ?? [120, 120, 200]);
    out.push(hslToRgb([h + 28, clamp(s + 0.1), clamp(l + 0.08 * (out.length % 2 ? 1 : -1))]));
  }
  return out;
}

export interface AuroraTheme {
  dark: boolean;
  base: RGB;
  blobs: RGB[];
  ink: RGB;
  ink2: RGB;
  ink3: RGB;
  accent: RGB;
  accentInk: RGB;
  accentText: RGB;
  /** Saturated, mid-light colours used by the visualisers and sparklines. */
  vis: RGB[];
  /** Text contrast ratio of ink-2 on the worst-case aurora blob. */
  ratio: number;
  pal: RGB[];
}

/** Builds a contrast-checked palette: raises/lowers blob lightness until body text reaches 4.5:1. */
export function buildTheme(pal: RGB[], mode: ThemeMode, vib: number): AuroraTheme {
  const dark = mode === 'dark';
  const [h0, s0] = rgbToHsl(pal[0]);
  const base = dark
    ? hslToRgb([h0, clamp(s0 * 0.55, 0.2, 0.55), 0.07])
    : hslToRgb([h0, clamp(s0 * 0.5, 0.25, 0.6), 0.955]);
  const inkB = dark ? hslToRgb([h0, 0.25, 0.97]) : hslToRgb([h0, 0.42, 0.085]);
  let L = dark ? 0.5 : 0.72;
  let blobs: RGB[] = pal;
  let worst: RGB = pal[0];
  let ink2: RGB = inkB;
  let ratio = 0;
  for (let k = 0; k < 30; k++) {
    blobs = pal.map((c) => {
      const [h, s, l] = rgbToHsl(c);
      return hslToRgb([
        h,
        clamp(s * vib + (dark ? 0.1 : 0.18), 0.32, 0.95),
        clamp(l, L - 0.1, L + 0.08),
      ]);
    });
    const eff = blobs.map((b) => mix(base, b, 0.8));
    worst = eff.reduce((a, b) => ((dark ? lum(b) > lum(a) : lum(b) < lum(a)) ? b : a));
    ink2 = mix(inkB, worst, 0.2);
    ratio = contrast(ink2, worst);
    if (ratio >= 4.5) break;
    L += dark ? -0.025 : 0.02;
  }
  const ink3 = mix(inkB, worst, 0.42);
  const sat = [...pal].sort((a, b) => rgbToHsl(b)[1] - rgbToHsl(a)[1])[0];
  const [ah, satValue] = rgbToHsl(sat);
  const S2 = clamp(satValue * vib, 0.58, 0.95);
  const accent = hslToRgb([ah, S2, dark ? 0.7 : 0.42]);
  const accentInk: RGB =
    contrast(accent, [8, 8, 12]) >= contrast(accent, [255, 255, 255])
      ? [8, 8, 12]
      : [255, 255, 255];
  let tl = dark ? 0.8 : 0.32;
  let accentText = hslToRgb([ah, S2, tl]);
  for (let k = 0; k < 20; k++) {
    accentText = hslToRgb([ah, S2, tl]);
    if (contrast(accentText, worst) >= 4.5) break;
    tl += dark ? 0.02 : -0.02;
  }
  const vis = pal.map((c): RGB => {
    const [h, s] = rgbToHsl(c);
    return hslToRgb([h, clamp(s * vib + 0.1, 0.45, 0.95), dark ? 0.68 : 0.44]);
  });
  return {
    dark,
    base,
    blobs,
    ink: inkB,
    ink2,
    ink3,
    accent,
    accentInk,
    accentText,
    vis,
    ratio,
    pal,
  };
}

/** CSS custom properties the stylesheet reads; written onto the shell root. */
export function themeVars(t: AuroraTheme, dark: AuroraTheme): Record<string, string> {
  const v: Record<string, string> = {
    '--au-base': css(t.base),
    '--au-accent': css(t.accent),
    '--au-accent-ink': css(t.accentInk),
    '--au-accent-text': css(t.accentText),
    '--au-ink': css(t.ink),
    '--au-ink-2': css(t.ink2),
    '--au-ink-3': css(t.ink3),
    '--au-accent-d': css(dark.accent),
    '--au-accent-d-ink': css(dark.accentInk),
  };
  t.blobs.forEach((b, i) => {
    v[`--au-c${i + 1}`] = css(b);
  });
  return v;
}
