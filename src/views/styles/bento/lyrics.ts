import { useEffect, useState } from 'react';

export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsState {
  lines: LyricLine[];
  /** Short source caption: `Synced`, `Searching…`, `No lyrics`. Only timestamped lyrics are shown. */
  label: string;
}

interface LrclibTrack {
  syncedLyrics?: string | null;
}

const NONE: LyricsState = { lines: [], label: 'No lyrics' };
const cache = new Map<string, LyricsState>();

function clean(title: string, artist: string): { title: string; artist: string } {
  const cleanTitle = title
    .replace(
      /\s*[([【](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|lyrics|visualizer|mv)|lyric\s*video|lyrics?|audio|video|visualizer|mv|hd|hq|4k|remastered[^)\]]*|live[^)\]]*|feat\.?[^)\]]*|ft\.?[^)\]]*)[)\]】]/gi,
      '',
    )
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s*[-|]\s*(?:youtube(?:\s+music)?|spotify|soundcloud).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanArtist = artist
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .split('•')[0]
    .replace(/\s+/g, ' ')
    .trim();
  return { title: cleanTitle || title, artist: cleanArtist || artist };
}

function parse(track: LrclibTrack | null | undefined): LyricsState | null {
  if (!track) return null;
  if (track.syncedLyrics?.trim()) {
    const lines: LyricLine[] = [];
    const pattern = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;
    for (const raw of track.syncedLyrics.split(/\r?\n/)) {
      const match = pattern.exec(raw);
      if (!match) continue;
      const text = match[4].trim();
      if (!text) continue;
      const frac = match[3] ? Number(match[3].padEnd(3, '0')) / 1000 : 0;
      lines.push({ time: Number(match[1]) * 60 + Number(match[2]) + frac, text });
    }
    if (lines.length > 0) {
      return { lines: lines.sort((a, b) => a.time - b.time), label: 'Synced' };
    }
  }
  return null;
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const response = await fetch(url, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`LRCLIB ${response.status}`);
  return (await response.json()) as T;
}

async function lookup(
  rawTitle: string,
  rawArtist: string,
  signal: AbortSignal,
): Promise<LyricsState> {
  const base = 'https://lrclib.net/api';
  const q = encodeURIComponent;
  const { title, artist } = clean(rawTitle, rawArtist);
  const bestOf = (list: LrclibTrack[] | null): LyricsState | null => {
    if (!Array.isArray(list)) return null;
    return parse(list.find((t) => t?.syncedLyrics?.trim()));
  };
  const direct = parse(
    await fetchJson<LrclibTrack>(
      `${base}/get?artist_name=${q(rawArtist)}&track_name=${q(rawTitle)}`,
      signal,
    ),
  );
  if (direct) return direct;
  if (title !== rawTitle || artist !== rawArtist) {
    const cleaned = parse(
      await fetchJson<LrclibTrack>(
        `${base}/get?artist_name=${q(artist)}&track_name=${q(title)}`,
        signal,
      ),
    );
    if (cleaned) return cleaned;
  }
  const byFields = bestOf(
    await fetchJson<LrclibTrack[]>(
      `${base}/search?track_name=${q(title)}&artist_name=${q(artist)}`,
      signal,
    ),
  );
  if (byFields) return byFields;
  const query = `${artist} ${title}`.trim();
  const broad = query
    ? bestOf(await fetchJson<LrclibTrack[]>(`${base}/search?q=${q(query)}`, signal))
    : null;
  return broad ?? NONE;
}

/** Time-synced lyrics for the current track (LRCLIB), cached per title/artist. */
export function useLyrics(title: string, artist: string, enabled: boolean): LyricsState {
  const key = `${title.trim().toLowerCase()}__${artist.trim().toLowerCase()}`;
  const [state, setState] = useState<LyricsState>(() => cache.get(key) ?? NONE);

  useEffect(() => {
    if (!enabled) return;
    const rawTitle = title.trim();
    const rawArtist = artist.trim();
    if (!rawTitle || rawTitle === 'No Media Playing') {
      setState(NONE);
      return;
    }
    const cached = cache.get(key);
    if (cached) {
      setState(cached);
      return;
    }
    setState({ lines: [], label: 'Searching…' });
    const controller = new AbortController();
    lookup(rawTitle, rawArtist, controller.signal)
      .then((result) => {
        cache.set(key, result);
        setState(result);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        console.warn('[bento] lyrics lookup failed', error);
        setState(NONE);
      });
    return () => controller.abort();
  }, [key, title, artist, enabled]);

  return state;
}

/** Index of the line that is current at `position` seconds. */
export function activeLine(lines: readonly LyricLine[], position: number): number {
  let index = 0;
  for (let i = 0; i < lines.length; i++) {
    if (position >= lines[i].time) index = i;
    else break;
  }
  return index;
}
