import { useEffect, useState } from 'react';
import { CANOPY_PALETTE, extractPalette, type RGB } from './color';

const cache = new Map<string, RGB[]>();

/** Keeps at most this many sampled palettes; data-URL keys are large, so the cache stays small. */
const CACHE_LIMIT = 24;

function remember(url: string, pal: RGB[]): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(url, pal);
}

/** Loads an image and samples a palette from it. Rejects on load failure or tainted canvas. */
export function samplePalette(url: string): Promise<RGB[]> {
  const hit = cache.get(url);
  if (hit) return Promise.resolve(hit);
  const { promise, resolve, reject } = Promise.withResolvers<RGB[]>();
  const img = new Image();
  // Without CORS the canvas would be tainted and unreadable; ask for it up front.
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const pal = extractPalette(img);
      remember(url, pal);
      resolve(pal);
    } catch (err) {
      reject(err);
    }
  };
  img.onerror = () => reject(new Error(`could not load image ${url.slice(0, 80)}`));
  img.src = url;
  return promise;
}

/**
 * Palette of the given image. Always returns something drawable: the Canopy brand palette while
 * loading, when there is no image, or when sampling fails (failures are logged, never thrown).
 */
export function useImagePalette(url: string | null): RGB[] {
  const [palette, setPalette] = useState<RGB[]>(() =>
    url ? (cache.get(url) ?? CANOPY_PALETTE) : CANOPY_PALETTE,
  );

  useEffect(() => {
    if (!url) {
      setPalette(CANOPY_PALETTE);
      return undefined;
    }
    let live = true;
    samplePalette(url)
      .then((pal) => {
        if (live) setPalette(pal);
      })
      .catch((err: unknown) => {
        console.warn('[aurora] palette extraction failed, using fallback palette', err);
        if (live) setPalette(CANOPY_PALETTE);
      });
    return () => {
      live = false;
    };
  }, [url]);

  return palette;
}
