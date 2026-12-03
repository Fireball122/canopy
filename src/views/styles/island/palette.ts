import { useEffect, useMemo, useState } from 'react';
import { type ArtPalette, clamp, type RGB, rgbToHex, warn } from './model';

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: RGB;
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return [(rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255];
}

const hsl = (h: number, s: number, l: number): string => rgbToHex(hslToRgb(h, s, l));

/** Deterministic palette from a string, used until artwork can be sampled. */
export function seedPalette(seed: string): ArtPalette {
  let hash = 7;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 360000;
  const h = hash % 360;
  return {
    colors: [hsl(h, 0.72, 0.62), hsl(h + 28, 0.66, 0.44), hsl(h - 38, 0.6, 0.28)],
    accent: hsl(h, 0.74, 0.68),
  };
}

const SAMPLE = 28;

function samplePixels(img: HTMLImageElement): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE;
  canvas.height = SAMPLE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2d canvas unavailable');
  ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
  return ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
}

interface HueBucket {
  weight: number;
  r: number;
  g: number;
  b: number;
}

/** Vibrant dominant colours of an already-loaded image (throws if the canvas is tainted). */
export function paletteFromImage(img: HTMLImageElement): ArtPalette {
  const data = samplePixels(img);
  const buckets: HueBucket[] = Array.from({ length: 12 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  const avg = { r: 0, g: 0, b: 0, n: 0 };
  const lums: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const px: RGB = [data[i], data[i + 1], data[i + 2]];
    const [h, s, l] = rgbToHsl(px);
    avg.r += px[0];
    avg.g += px[1];
    avg.b += px[2];
    avg.n += 1;
    lums.push(l);
    if (s > 0.22 && l > 0.14 && l < 0.88) {
      const bucket = buckets[Math.floor(h / 30) % 12];
      const w = s * (1 - Math.abs(l - 0.52));
      bucket.weight += w;
      bucket.r += px[0] * w;
      bucket.g += px[1] * w;
      bucket.b += px[2] * w;
    }
  }
  if (avg.n === 0) throw new Error('artwork has no opaque pixels');
  const cut = [...lums].sort((a, b) => a - b)[Math.floor(lums.length * 0.25)] ?? 0.2;
  const dark = { r: 0, g: 0, b: 0, n: 0 };
  for (let i = 0, k = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    if (lums[k++] > cut) continue;
    dark.r += data[i];
    dark.g += data[i + 1];
    dark.b += data[i + 2];
    dark.n += 1;
  }
  const ranked = buckets.filter((b) => b.weight > 0).sort((a, b) => b.weight - a.weight);
  const toRgb = (b: HueBucket): RGB => [b.r / b.weight, b.g / b.weight, b.b / b.weight];
  const avgRgb: RGB = [avg.r / avg.n, avg.g / avg.n, avg.b / avg.n];
  const darkRgb: RGB = dark.n ? [dark.r / dark.n, dark.g / dark.n, dark.b / dark.n] : avgRgb;
  const first = ranked[0] ? toRgb(ranked[0]) : avgRgb;
  const second = ranked[1] ? toRgb(ranked[1]) : first;
  const [fh, fs] = rgbToHsl(first);
  const [sh, ss, sl] = rgbToHsl(second);
  const accent = hslToRgb(fh, clamp(fs + 0.1, 0.45, 0.9), 0.66);
  const a = hslToRgb(fh, clamp(fs, 0.4, 0.95), 0.6);
  const b = hslToRgb(sh, clamp(ss, 0.35, 0.9), clamp(sl, 0.35, 0.5));
  const [dh, ds] = rgbToHsl(darkRgb);
  const c = hslToRgb(dh, clamp(ds, 0.25, 0.7), 0.22);
  return { colors: [rgbToHex(a), rgbToHex(b), rgbToHex(c)], accent: rgbToHex(accent) };
}

/** Five distinct swatches (dark → light) from an image, for the wallpaper palette strip. */
export function swatchesFromImage(img: HTMLImageElement, count = 5): string[] {
  const data = samplePixels(img);
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5);
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bin.n += 1;
    bin.r += data[i];
    bin.g += data[i + 1];
    bin.b += data[i + 2];
    bins.set(key, bin);
  }
  const picked: RGB[] = [];
  const sorted = [...bins.values()].sort((a, b) => b.n - a.n);
  for (const bin of sorted) {
    const rgb: RGB = [bin.r / bin.n, bin.g / bin.n, bin.b / bin.n];
    const far = picked.every(
      (p) => Math.abs(p[0] - rgb[0]) + Math.abs(p[1] - rgb[1]) + Math.abs(p[2] - rgb[2]) > 96,
    );
    if (far) picked.push(rgb);
    if (picked.length === count) break;
  }
  return picked.sort((a, b) => rgbToHsl(a)[2] - rgbToHsl(b)[2]).map(rgbToHex);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  const { promise, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`image failed to load: ${src.slice(0, 80)}`));
  img.src = src;
  return promise;
}

/**
 * Palette for the current track. Starts with a deterministic seed palette and upgrades to colours
 * sampled from the real artwork when the canvas can read it.
 */
export function useArtPalette(url: string | null, seed: string): ArtPalette {
  const fallback = useMemo(() => seedPalette(seed), [seed]);
  const [sampled, setSampled] = useState<{ url: string; palette: ArtPalette } | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    loadImage(url)
      .then((img) => {
        const palette = paletteFromImage(img);
        if (!cancelled) setSampled({ url, palette });
      })
      .catch((err: unknown) => {
        warn('artwork palette unavailable, using seeded colours', err);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return url && sampled?.url === url ? sampled.palette : fallback;
}
