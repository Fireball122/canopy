import { useEffect, useState } from 'react';

/** Resolved cover URL per `artist|title`; '' records a confirmed "no artwork" answer. */
const artworkCache = new Map<string, string>();

/** Titles the host reports when nothing is playing; never looked up on iTunes. */
const PLACEHOLDER_TITLES: Readonly<Record<string, true>> = {
  'system audio': true,
  'no media': true,
  'no media playing': true,
};

function readArtworkUrl(data: unknown): string | null {
  if (!data || typeof data !== 'object' || !('results' in data) || !Array.isArray(data.results)) {
    return null;
  }
  const first: unknown = data.results[0];
  if (
    !first ||
    typeof first !== 'object' ||
    !('artworkUrl100' in first) ||
    typeof first.artworkUrl100 !== 'string'
  ) {
    return null;
  }
  return first.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb');
}

/**
 * Resolves high-resolution album artwork for the current track.
 * A host-provided thumbnail wins; otherwise the iTunes search API is queried (in-memory cache)
 * for a 600x600 cover. A looked-up cover is tied to the track it was found for, so it is never
 * returned for a different track (not even for the render before the lookup effect runs).
 */
export function useAlbumArt(
  title?: string | null,
  artist?: string | null,
  smtcThumbnail?: string | null,
): string | null {
  const [brokenThumbnail, setBrokenThumbnail] = useState<string | null>(null);
  const hostThumbnail =
    smtcThumbnail?.trim() && smtcThumbnail !== brokenThumbnail ? smtcThumbnail : null;
  const cleanTitle = (title || '').trim();
  const cleanArtist = (artist || '').trim();
  const lookupKey =
    !cleanTitle || Object.hasOwn(PLACEHOLDER_TITLES, cleanTitle.toLowerCase())
      ? ''
      : `${cleanArtist.toLowerCase()}|${cleanTitle.toLowerCase()}`;
  const [found, setFound] = useState<{ key: string; url: string | null }>({ key: '', url: null });

  // A thumbnail that does not load falls through to the online lookup instead of a broken image.
  useEffect(() => {
    if (!hostThumbnail) return;
    const probe = new Image();
    probe.onerror = () => setBrokenThumbnail(hostThumbnail);
    probe.src = hostThumbnail;
    return () => {
      probe.onerror = null;
    };
  }, [hostThumbnail]);

  useEffect(() => {
    if (hostThumbnail || !lookupKey) return;

    const cached = artworkCache.get(lookupKey);
    if (cached !== undefined) {
      setFound({ key: lookupKey, url: cached || null });
      return;
    }

    // Aborting on track change/unmount also keeps a superseded lookup from writing the cache:
    // only an answer for the track still on screen is recorded, including "no artwork".
    const controller = new AbortController();
    const fetchArt = async () => {
      try {
        const query = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=1`,
          { signal: controller.signal },
        );
        if (!res.ok) return;

        const resolved = readArtworkUrl(await res.json());
        if (controller.signal.aborted) return;
        artworkCache.set(lookupKey, resolved ?? '');
        setFound({ key: lookupKey, url: resolved });
      } catch {
        // Network offline, query failed, or the lookup was superseded: no cover for this track
      }
    };

    void fetchArt();

    return () => {
      controller.abort();
    };
  }, [hostThumbnail, lookupKey, cleanTitle, cleanArtist]);

  if (hostThumbnail) return hostThumbnail;
  return found.key === lookupKey ? found.url : null;
}
