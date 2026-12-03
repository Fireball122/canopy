import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface LyricLine {
  time: number;
  text: string;
}

export type LyricsStatus = 'idle' | 'loading' | 'ready' | 'none';

export interface LyricsState {
  lines: LyricLine[];
  status: LyricsStatus;
  /** True when the lines only carry spread-out placeholder timings (plain, unsynced lyrics). */
  synced: boolean;
}

interface LrclibTrack {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const EMPTY: LyricsState = { lines: [], status: 'idle', synced: false };
const cache = new Map<string, LyricsState>();

/** Strips "(Official Video)", "feat. …", "- Topic" and similar noise from SMTC metadata. */
function cleanMetadata(rawTitle: string, rawArtist: string): { title: string; artist: string } {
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

function parseLrc(item: LrclibTrack, durationSecs: number): LyricsState | null {
  const synced = item.syncedLyrics?.trim();
  if (synced) {
    const out: LyricLine[] = [];
    for (const raw of synced.split(/\r?\n/)) {
      const m = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/.exec(raw);
      if (!m) continue;
      const text = m[4].trim();
      if (!text) continue;
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
      out.push({ time: Number(m[1]) * 60 + Number(m[2]) + frac, text });
    }
    if (out.length > 0) {
      out.sort((a, b) => a.time - b.time);
      if (out[0].time > 4) out.unshift({ time: 0, text: '♪' });
      return { lines: out, status: 'ready', synced: true };
    }
  }
  const plain = item.plainLyrics?.trim();
  if (plain) {
    const rows = plain
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (rows.length > 0) {
      const span = Math.max(60, durationSecs || 210) * 0.88;
      const lines = rows.map((text, i) => ({ time: Math.floor((i / rows.length) * span), text }));
      return { lines, status: 'ready', synced: false };
    }
  }
  return null;
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  return (await res.json()) as T;
}

async function lookup(
  rawTitle: string,
  rawArtist: string,
  duration: number,
  signal: AbortSignal,
): Promise<LyricsState | null> {
  const api = 'https://lrclib.net/api';
  const q = encodeURIComponent;
  const { title, artist } = cleanMetadata(rawTitle, rawArtist);

  const direct = async (t: string, a: string) => {
    const item = await getJson<LrclibTrack>(
      `${api}/get?artist_name=${q(a)}&track_name=${q(t)}`,
      signal,
    );
    return item ? parseLrc(item, duration) : null;
  };
  const search = async (url: string) => {
    const list = await getJson<LrclibTrack[]>(url, signal);
    if (!Array.isArray(list)) return null;
    const pick =
      list.find((i) => i?.syncedLyrics?.trim()) ?? list.find((i) => i?.plainLyrics?.trim());
    return pick ? parseLrc(pick, duration) : null;
  };

  let found = await direct(rawTitle, rawArtist);
  if (!found && (title !== rawTitle || artist !== rawArtist)) found = await direct(title, artist);
  if (!found) found = await search(`${api}/search?track_name=${q(title)}&artist_name=${q(artist)}`);
  if (!found && `${artist} ${title}`.trim()) {
    found = await search(`${api}/search?q=${q(`${artist} ${title}`.trim())}`);
  }
  return found;
}

/** Live lyrics for the current track (LRCLIB), cached per track; synced when timestamps exist. */
export function useLyrics(
  title: string,
  artist: string,
  durationSecs: number,
  enabled: boolean,
): LyricsState {
  const [state, setState] = useState<LyricsState>(EMPTY);

  // Duration only seeds the spread of unsynced lyrics; it must not trigger a re-fetch.
  const durationRef = useRef(durationSecs);
  useLayoutEffect(() => {
    durationRef.current = durationSecs;
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const rawTitle = title.trim();
    const rawArtist = artist.trim();
    if (!rawTitle || rawTitle === 'No Media Playing') {
      setState({ lines: [], status: 'none', synced: false });
      return undefined;
    }
    const key = `${rawTitle.toLowerCase()}__${rawArtist.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit) {
      setState(hit);
      return undefined;
    }
    setState({ lines: [], status: 'loading', synced: false });
    const controller = new AbortController();
    lookup(rawTitle, rawArtist, durationRef.current, controller.signal)
      .then((found) => {
        const result: LyricsState = found ?? { lines: [], status: 'none', synced: false };
        cache.set(key, result);
        setState(result);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.warn('[aurora] lyrics lookup failed', err);
        setState({ lines: [], status: 'none', synced: false });
      });
    return () => controller.abort();
  }, [title, artist, enabled]);

  return state;
}
