import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface LyricLine {
  time: number;
  text: string;
}

/** `plain` = real lyrics without timestamps; their line times are only an even spread. */
export type LyricsStatus = 'idle' | 'loading' | 'ready' | 'plain' | 'none';

interface LrclibTrack {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const cache = new Map<string, { lines: LyricLine[]; synced: boolean }>();

function cleanMeta(rawTitle: string, rawArtist: string): { title: string; artist: string } {
  const title = rawTitle
    .replace(
      /\s*[([【](?:official[^)\]】]*|lyrics?[^)\]】]*|audio|video|visualizer|mv|hd|hq|4k|remastered[^)\]】]*|live[^)\]】]*|feat\.?[^)\]】]*|ft\.?[^)\]】]*)[)\]】]/gi,
      '',
    )
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const artist = rawArtist
    .replace(/\s*-\s*topic$/i, '')
    .split('•')[0]
    .replace(/\s+/g, ' ')
    .trim();
  return { title: title || rawTitle.trim(), artist: artist || rawArtist.trim() };
}

function parseLrc(
  synced: string | null | undefined,
  plain: string | null | undefined,
  dur: number,
): { lines: LyricLine[]; synced: boolean } {
  if (synced?.trim()) {
    const out: LyricLine[] = [];
    for (const raw of synced.split(/\r?\n/)) {
      const m = raw.match(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/);
      if (!m) continue;
      const text = m[4].trim();
      if (!text) continue;
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
      out.push({ time: Number(m[1]) * 60 + Number(m[2]) + frac, text });
    }
    if (out.length > 0) return { lines: out.sort((a, b) => a.time - b.time), synced: true };
  }
  if (plain?.trim()) {
    const lines = plain
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const span = Math.max(60, dur || 210) * 0.88;
    return {
      lines: lines.map((text, i) => ({ time: Math.floor((i / lines.length) * span), text })),
      synced: false,
    };
  }
  return { lines: [], synced: false };
}

async function fetchTrack(url: string, signal: AbortSignal): Promise<LrclibTrack | null> {
  const res = await fetch(url, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
  const data: unknown = await res.json();
  if (Array.isArray(data)) {
    const first = data.find(
      (d): d is LrclibTrack =>
        typeof d === 'object' && d !== null && ('syncedLyrics' in d || 'plainLyrics' in d),
    );
    return first ?? null;
  }
  return data && typeof data === 'object' ? (data as LrclibTrack) : null;
}

/** Index of the line being sung at `position` (-1 before the first line). */
export function lyricIndexAt(lines: readonly LyricLine[], position: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (position >= lines[i].time) idx = i;
    else break;
  }
  return idx;
}

/** Synced lyrics for the current track from LRCLIB (same source as the classic Media view). */
export function useLyrics(
  title: string,
  artist: string,
  duration: number,
): { lines: LyricLine[]; status: LyricsStatus } {
  const durationRef = useRef(duration);
  useLayoutEffect(() => {
    durationRef.current = duration;
  });
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [status, setStatus] = useState<LyricsStatus>('idle');

  useEffect(() => {
    const t = title.trim();
    const a = artist.trim();
    if (!t || t === 'No Media Playing') {
      setLines([]);
      setStatus('none');
      return;
    }
    const key = `${t.toLowerCase()}__${a.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit) {
      setLines(hit.lines);
      setStatus(hit.lines.length === 0 ? 'none' : hit.synced ? 'ready' : 'plain');
      return;
    }
    const ctrl = new AbortController();
    setLines([]);
    setStatus('loading');
    const clean = cleanMeta(t, a);
    const q = (x: string) => encodeURIComponent(x);
    const urls = [
      `https://lrclib.net/api/get?artist_name=${q(a)}&track_name=${q(t)}`,
      `https://lrclib.net/api/get?artist_name=${q(clean.artist)}&track_name=${q(clean.title)}`,
      `https://lrclib.net/api/search?track_name=${q(clean.title)}&artist_name=${q(clean.artist)}`,
      `https://lrclib.net/api/search?q=${q(`${clean.artist} ${clean.title}`.trim())}`,
    ];
    void (async () => {
      try {
        for (const url of urls) {
          const track = await fetchTrack(url, ctrl.signal);
          const parsed = track
            ? parseLrc(track.syncedLyrics, track.plainLyrics, durationRef.current)
            : { lines: [], synced: false };
          if (parsed.lines.length > 0) {
            cache.set(key, parsed);
            setLines(parsed.lines);
            setStatus(parsed.synced ? 'ready' : 'plain');
            return;
          }
        }
        cache.set(key, { lines: [], synced: false });
        setStatus('none');
      } catch (err) {
        if (ctrl.signal.aborted) return;
        console.warn('[tiling] lyrics lookup failed', err);
        setStatus('none');
      }
    })();
    return () => ctrl.abort();
  }, [title, artist]);

  return { lines, status };
}
