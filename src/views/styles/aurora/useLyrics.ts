import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fetchTrackLyrics, getCachedLyrics, type LyricLine } from '../../../services/lyrics';

export type { LyricLine };

export type LyricsStatus = 'idle' | 'loading' | 'ready' | 'none';

export interface LyricsState {
  lines: LyricLine[];
  status: LyricsStatus;
  /** True when the lines only carry spread-out placeholder timings (plain, unsynced lyrics). */
  synced: boolean;
}

const EMPTY: LyricsState = { lines: [], status: 'idle', synced: false };

/** Live lyrics for the current track (LRCLIB), backed by the shared lyrics service. */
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
    const hit = getCachedLyrics(rawTitle, rawArtist);
    if (hit) {
      setState({
        lines: hit.lines,
        status: hit.lines.length > 0 ? 'ready' : 'none',
        synced: hit.synced,
      });
      return undefined;
    }
    setState({ lines: [], status: 'loading', synced: false });
    const controller = new AbortController();
    fetchTrackLyrics(rawTitle, rawArtist, durationRef.current, controller.signal, {
      allowPlain: true,
      introGlyph: true,
    })
      .then((found) => {
        if (controller.signal.aborted) return;
        setState({
          lines: found.lines,
          status: found.lines.length > 0 ? 'ready' : 'none',
          synced: found.synced,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('[aurora] lyrics lookup failed', err);
        setState({ lines: [], status: 'none', synced: false });
      });
    return () => controller.abort();
  }, [title, artist, enabled]);

  return state;
}
