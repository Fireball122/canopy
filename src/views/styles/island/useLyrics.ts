import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { warn } from './model';

export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsState {
  lines: LyricLine[];
  /** short caption: where the lyrics came from, or why there are none */
  label: string;
  /** false for plain lyrics: line times are only an even spread, so nothing may follow playback */
  synced: boolean;
  loading: boolean;
}

interface LrclibTrack {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const EMPTY: LyricsState = { lines: [], label: 'No lyrics', synced: false, loading: false };
const cache = new Map<string, LyricsState>();

const LRC_LINE = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;

function parseLrc(
  synced: string | null | undefined,
  plain: string | null | undefined,
  duration: number,
): LyricLine[] {
  if (synced?.trim()) {
    const lines: LyricLine[] = [];
    for (const raw of synced.split(/\r?\n/)) {
      const m = raw.match(LRC_LINE);
      if (!m) continue;
      const text = m[4].trim();
      if (!text) continue;
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
      lines.push({ time: Number(m[1]) * 60 + Number(m[2]) + frac, text });
    }
    if (lines.length > 0) return lines.sort((a, b) => a.time - b.time);
  }
  if (plain?.trim()) {
    const rows = plain
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const span = Math.max(60, duration || 210) * 0.88;
    return rows.map((text, i) => ({ text, time: Math.floor((i / rows.length) * span) }));
  }
  return [];
}

function cleanMetadata(title: string, artist: string): { title: string; artist: string } {
  const cleanTitle = title
    .replace(
      /\s*[([【](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|lyrics|visualizer|mv)|lyric\s*video|lyrics?|audio|video|visualizer|mv|hd|hq|4k|remastered[^)\]]*|live[^)\]]*|feat\.?[^)\]]*|ft\.?[^)\]]*)[)\]】]/gi,
      '',
    )
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s*[-|]\s*(?:youtube(?:\s+music)?|spotify|soundcloud).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  let cleanArtist = artist
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .split('•')[0]
    .replace(/\s+/g, ' ')
    .trim();
  if (/^(windows smtc audio|unknown artist|no media playing)$/i.test(cleanArtist)) cleanArtist = '';
  return { title: cleanTitle || title.trim(), artist: cleanArtist || artist.trim() };
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  return (await res.json()) as T;
}

async function lookup(
  title: string,
  artist: string,
  duration: number,
  signal: AbortSignal,
): Promise<LyricsState> {
  const base = 'https://lrclib.net/api';
  const clean = cleanMetadata(title, artist);
  const toState = (track: LrclibTrack | null | undefined): LyricsState | null => {
    if (!track) return null;
    const lines = parseLrc(track.syncedLyrics, track.plainLyrics, duration);
    if (lines.length === 0) return null;
    return {
      lines,
      label: track.syncedLyrics?.trim() ? 'LRCLIB synced' : 'LRCLIB lyrics',
      synced: Boolean(track.syncedLyrics?.trim()) && lines.length > 0,
      loading: false,
    };
  };
  const exact = (t: string, a: string) =>
    `${base}/get?artist_name=${encodeURIComponent(a)}&track_name=${encodeURIComponent(t)}`;

  const direct = toState(await fetchJson<LrclibTrack>(exact(title, artist), signal));
  if (direct) return direct;
  if (clean.title !== title || clean.artist !== artist) {
    const cleaned = toState(await fetchJson<LrclibTrack>(exact(clean.title, clean.artist), signal));
    if (cleaned) return cleaned;
  }
  const queries = [
    `${base}/search?track_name=${encodeURIComponent(clean.title)}&artist_name=${encodeURIComponent(clean.artist)}`,
    `${base}/search?q=${encodeURIComponent(`${clean.artist} ${clean.title}`.trim())}`,
  ];
  for (const url of queries) {
    const list = await fetchJson<LrclibTrack[]>(url, signal);
    if (!Array.isArray(list)) continue;
    const best =
      list.find((t) => t?.syncedLyrics?.trim()) ?? list.find((t) => t?.plainLyrics?.trim());
    const found = toState(best);
    if (found) return found;
  }
  return EMPTY;
}

/** Time-synced lyrics for the current track (LRCLIB), cached per title + artist. */
export function useLyrics(
  title: string,
  artist: string,
  duration: number,
  enabled: boolean,
): LyricsState {
  const [state, setState] = useState<LyricsState>(EMPTY);
  // Duration only seeds the spread of unsynced lyrics; it must not restart the lookup.
  const durationRef = useRef(duration);
  useLayoutEffect(() => {
    durationRef.current = duration;
  });

  useEffect(() => {
    if (!enabled) return;
    const t = title.trim();
    const a = artist.trim();
    if (!t || /^(no media playing|system audio)$/i.test(t)) {
      setState(EMPTY);
      return;
    }
    const key = `${t.toLowerCase()}__${a.toLowerCase()}`;
    const cached = cache.get(key);
    if (cached) {
      setState(cached);
      return;
    }
    const controller = new AbortController();
    setState({ lines: [], label: 'Searching lyrics…', synced: false, loading: true });
    lookup(t, a, durationRef.current, controller.signal)
      .then((found) => {
        cache.set(key, found);
        if (!controller.signal.aborted) setState(found);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        warn('lyrics lookup failed', err);
        setState({ lines: [], label: 'Lyrics unavailable', synced: false, loading: false });
      });
    return () => controller.abort();
  }, [title, artist, enabled]);

  return state;
}

/** Index of the line active at time `t` (seconds); -1 before the first line. */
export function lyricIndexAt(lines: readonly LyricLine[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
