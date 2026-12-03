import { useEffect, useState } from 'react';
import { rgb2hex } from './palettes';

const SAMPLE = 28;
const K = 5;
const cache = new Map<string, string[]>();

type Rgb = [number, number, number];

function dist2(a: Rgb, b: Rgb): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

/** Small deterministic k-means (farthest-point seeding) over a down-sampled image. */
function kmeans(px: Rgb[]): string[] {
  if (px.length === 0) return [];
  const centers: Rgb[] = [[...px[0]]];
  while (centers.length < Math.min(K, px.length)) {
    let best = px[0];
    let bd = -1;
    for (const p of px) {
      const d = Math.min(...centers.map((c) => dist2(p, c)));
      if (d > bd) {
        bd = d;
        best = p;
      }
    }
    centers.push([...best]);
  }
  const counts = new Array<number>(centers.length).fill(0);
  for (let iter = 0; iter < 6; iter++) {
    const sums = centers.map(() => [0, 0, 0]);
    counts.fill(0);
    for (const p of px) {
      let bi = 0;
      let bd = Number.POSITIVE_INFINITY;
      centers.forEach((c, i) => {
        const d = dist2(p, c);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      sums[bi][0] += p[0];
      sums[bi][1] += p[1];
      sums[bi][2] += p[2];
      counts[bi]++;
    }
    centers.forEach((c, i) => {
      if (counts[i] > 0) {
        c[0] = sums[i][0] / counts[i];
        c[1] = sums[i][1] / counts[i];
        c[2] = sums[i][2] / counts[i];
      }
    });
  }
  // Prefer vivid, well-represented colours first (a good accent), keep dark ones last.
  const scored = centers.map((c, i) => {
    const mx = Math.max(...c);
    const mn = Math.min(...c);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const val = mx / 255;
    return { c, score: counts[i] * (0.35 + sat) * (val > 0.25 ? 1 : 0.25) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => rgb2hex(s.c));
}

function sampleColors(img: HTMLImageElement): string[] {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE;
  canvas.height = SAMPLE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
  const data = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
  const px: Rgb[] = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 128) px.push([data[i], data[i + 1], data[i + 2]]);
  }
  return kmeans(px);
}

export function extractPalette(url: string): Promise<string[]> {
  const hit = cache.get(url);
  if (hit) return Promise.resolve(hit);
  const { promise, resolve } = Promise.withResolvers<string[]>();
  const img = new Image();
  if (!url.startsWith('data:')) img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const out = sampleColors(img);
      cache.set(url, out);
      resolve(out);
    } catch (err) {
      console.warn('[tiling] could not read image pixels for palette extraction', err);
      resolve([]);
    }
  };
  img.onerror = () => {
    console.warn('[tiling] image failed to load for palette extraction');
    resolve([]);
  };
  img.src = url;
  return promise;
}

/** Dominant colours (hex, most accent-worthy first) of the image at `url`; empty until known. */
export function useImageColors(url: string | null | undefined): string[] {
  const [colors, setColors] = useState<string[]>([]);
  useEffect(() => {
    if (!url) {
      setColors([]);
      return;
    }
    let live = true;
    void extractPalette(url).then((c) => {
      if (live) setColors(c);
    });
    return () => {
      live = false;
    };
  }, [url]);
  return colors;
}
