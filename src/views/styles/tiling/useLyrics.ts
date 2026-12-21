import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  fetchTrackLyrics,
  findLyricIndexAt,
  getCachedLyrics,
  type LyricLine,
} from '../../../services/lyrics';

export type { LyricLine };

/** `plain` = real lyrics without timestamps; their line times are only an even spread. */
export type LyricsStatus = 'idle' | 'loading' | 'ready' | 'plain' | 'none';

/** Index of the line being sung at `position` (-1 before the first line). */
export function lyricIndexAt(lines: readonly LyricLine[], position: number): number {
  return findLyricIndexAt(lines, position);
}

/** Synced lyrics for the current track from LRCLIB, backed by the shared lyrics service. */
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
    const hit = getCachedLyrics(t, a);
    if (hit) {
      setLines(hit.lines);
      setStatus(hit.lines.length === 0 ? 'none' : hit.synced ? 'ready' : 'plain');
      return;
    }
    const ctrl = new AbortController();
    setLines([]);
    setStatus('loading');
    fetchTrackLyrics(t, a, durationRef.current, ctrl.signal, { allowPlain: true })
      .then((parsed) => {
        if (ctrl.signal.aborted) return;
        setLines(parsed.lines);
        setStatus(parsed.lines.length === 0 ? 'none' : parsed.synced ? 'ready' : 'plain');
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        console.warn('[tiling] lyrics lookup failed', err);
        setStatus('none');
      });
    return () => ctrl.abort();
  }, [title, artist]);

  return { lines, status };
}
