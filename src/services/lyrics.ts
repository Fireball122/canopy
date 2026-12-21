export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsLookupResult {
  lines: LyricLine[];
  /** True when timestamps came from LRCLIB synced lyrics rather than an even plain-text spread. */
  synced: boolean;
}

interface LrclibTrack {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const EMPTY_RESULT: LyricsLookupResult = { lines: [], synced: false };
const MAX_CACHE_ENTRIES = 120;
const cache = new Map<string, LyricsLookupResult>();

const LRC_LINE_RE = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;

function trackCacheKey(title: string, artist: string): string {
  return `${title.trim().toLowerCase()}__${artist.trim().toLowerCase()}`;
}

function storeInCache(key: string, result: LyricsLookupResult): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, result);
}

/** Strips "(Official Video)", "feat. …", "- Topic" and similar noise from SMTC metadata. */
export function cleanTrackMetadata(
  rawTitle: string,
  rawArtist: string,
): { title: string; artist: string } {
  let title = rawTitle
    .replace(
      /\s*[([【](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|lyrics|visualizer|mv)|lyric\s*video|lyrics?|audio|video|visualizer|mv|hd|hq|4k|remastered[^)\]]*|live[^)\]]*|feat\.?[^)\]]*|ft\.?[^)\]]*)[)\]】]/gi,
      '',
    )
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s*[-|]\s*(?:youtube(?:\s+music)?|spotify|soundcloud).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  let artist = rawArtist
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*[([](?:feat\.?|ft\.?)[^)\]]*[)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .split('•')[0]
    .replace(/\s+/g, ' ')
    .trim();
  const lowered = artist.toLowerCase();
  if (
    lowered === 'windows smtc audio' ||
    lowered === 'unknown artist' ||
    lowered === 'no media playing'
  ) {
    artist = '';
  }
  if (title.includes(' - ')) {
    const parts = title
      .split(' - ')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2 && (!artist || artist.toLowerCase().includes('youtube'))) {
      artist = parts[0];
      title = parts.slice(1).join(' - ');
    }
  }
  return { title: title || rawTitle.trim(), artist: artist || rawArtist.trim() };
}

/** Parses LRC synced lyrics (or evenly spreads plain lyrics when allowed). */
export function parseLrcLyrics(
  synced: string | null | undefined,
  plain: string | null | undefined,
  durationSecs: number,
  options?: { allowPlain?: boolean; introGlyph?: boolean },
): LyricsLookupResult {
  const allowPlain = options?.allowPlain ?? true;
  if (synced?.trim()) {
    const lines: LyricLine[] = [];
    for (const raw of synced.split(/\r?\n/)) {
      const match = LRC_LINE_RE.exec(raw);
      if (!match) continue;
      const text = match[4].trim();
      if (!text) continue;
      const frac = match[3] ? Number(match[3].padEnd(3, '0')) / 1000 : 0;
      lines.push({ time: Number(match[1]) * 60 + Number(match[2]) + frac, text });
    }
    if (lines.length > 0) {
      lines.sort((a, b) => a.time - b.time);
      if (options?.introGlyph && lines[0].time > 4) {
        lines.unshift({ time: 0, text: '♪' });
      }
      return { lines, synced: true };
    }
  }
  if (allowPlain && plain?.trim()) {
    const rows = plain
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (rows.length > 0) {
      const span = Math.max(60, durationSecs || 210) * 0.88;
      return {
        lines: rows.map((text, idx) => ({ time: Math.floor((idx / rows.length) * span), text })),
        synced: false,
      };
    }
  }
  return EMPTY_RESULT;
}

/** Index of the active line at `positionSecs` (-1 before the first line). */
export function findLyricIndexAt(lines: readonly LyricLine[], positionSecs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= positionSecs) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

async function fetchLrclibJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  return (await res.json()) as T;
}

export function getCachedLyrics(
  title: string,
  artist: string,
  options?: { allowPlain?: boolean },
): LyricsLookupResult | undefined {
  const hit = cache.get(trackCacheKey(title, artist));
  if (!hit) return undefined;
  if (options?.allowPlain === false && !hit.synced) return EMPTY_RESULT;
  return hit;
}

/** Fetches lyrics from LRCLIB with exact, cleaned, fielded, and broad fallback queries. */
export async function fetchTrackLyrics(
  rawTitle: string,
  rawArtist: string,
  durationSecs: number,
  signal: AbortSignal,
  options?: { allowPlain?: boolean; introGlyph?: boolean },
): Promise<LyricsLookupResult> {
  const trimmedTitle = rawTitle.trim();
  const trimmedArtist = rawArtist.trim();
  if (!trimmedTitle || /^(no media playing|system audio)$/i.test(trimmedTitle)) {
    return EMPTY_RESULT;
  }

  const key = trackCacheKey(trimmedTitle, trimmedArtist);
  const allowPlain = options?.allowPlain ?? true;
  const cached = cache.get(key);
  if (cached) {
    if (!allowPlain && !cached.synced) return EMPTY_RESULT;
    return cached;
  }

  const api = 'https://lrclib.net/api';
  const q = encodeURIComponent;
  const clean = cleanTrackMetadata(trimmedTitle, trimmedArtist);

  const tryDirect = async (t: string, a: string): Promise<LyricsLookupResult | null> => {
    const item = await fetchLrclibJson<LrclibTrack>(
      `${api}/get?artist_name=${q(a)}&track_name=${q(t)}`,
      signal,
    );
    if (!item) return null;
    const parsed = parseLrcLyrics(item.syncedLyrics, item.plainLyrics, durationSecs, options);
    return parsed.lines.length > 0 ? parsed : null;
  };

  const trySearch = async (url: string): Promise<LyricsLookupResult | null> => {
    const list = await fetchLrclibJson<LrclibTrack[]>(url, signal);
    if (!Array.isArray(list)) return null;
    const pick =
      list.find((item) => item?.syncedLyrics?.trim()) ??
      (allowPlain ? list.find((item) => item?.plainLyrics?.trim()) : undefined);
    if (!pick) return null;
    const parsed = parseLrcLyrics(pick.syncedLyrics, pick.plainLyrics, durationSecs, options);
    return parsed.lines.length > 0 ? parsed : null;
  };

  let found = await tryDirect(trimmedTitle, trimmedArtist);
  if (!found && (clean.title !== trimmedTitle || clean.artist !== trimmedArtist)) {
    found = await tryDirect(clean.title, clean.artist);
  }
  if (!found) {
    found = await trySearch(
      `${api}/search?track_name=${q(clean.title)}&artist_name=${q(clean.artist)}`,
    );
  }
  if (!found && `${clean.artist} ${clean.title}`.trim()) {
    found = await trySearch(`${api}/search?q=${q(`${clean.artist} ${clean.title}`.trim())}`);
  }

  const result = found ?? EMPTY_RESULT;
  // Store full results when plain lyrics were allowed; don't poison cache with synced-only misses.
  if (allowPlain || result.synced) {
    storeInCache(key, result);
  }
  return result;
}
