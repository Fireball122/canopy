import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  fetchTrackLyrics,
  findLyricIndexAt,
  getCachedLyrics,
  type LyricLine,
} from '../../../services/lyrics';
import { warn } from './model';

export type { LyricLine };

export interface LyricsState {
  lines: LyricLine[];
  /** short caption: where the lyrics came from, or why there are none */
  label: string;
  /** false for plain lyrics: line times are only an even spread, so nothing may follow playback */
  synced: boolean;
  loading: boolean;
}

const EMPTY: LyricsState = { lines: [], label: 'No lyrics', synced: false, loading: false };

/** Time-synced lyrics for the current track (LRCLIB), backed by the shared lyrics service. */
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
    const cached = getCachedLyrics(t, a);
    if (cached) {
      setState(
        cached.lines.length > 0
          ? {
              lines: cached.lines,
              label: cached.synced ? 'LRCLIB synced' : 'LRCLIB lyrics',
              synced: cached.synced,
              loading: false,
            }
          : EMPTY,
      );
      return;
    }
    const controller = new AbortController();
    setState({ lines: [], label: 'Searching lyrics…', synced: false, loading: true });
    fetchTrackLyrics(t, a, durationRef.current, controller.signal, { allowPlain: true })
      .then((found) => {
        if (controller.signal.aborted) return;
        setState(
          found.lines.length > 0
            ? {
                lines: found.lines,
                label: found.synced ? 'LRCLIB synced' : 'LRCLIB lyrics',
                synced: found.synced,
                loading: false,
              }
            : EMPTY,
        );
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
  return findLyricIndexAt(lines, t);
}
