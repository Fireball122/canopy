import { useEffect, useState } from 'react';
import {
  fetchTrackLyrics,
  findLyricIndexAt,
  getCachedLyrics,
  type LyricLine,
} from '../../../services/lyrics';

export type { LyricLine };

export interface LyricsState {
  lines: LyricLine[];
  /** Short source caption: `Synced`, `Searching…`, `No lyrics`. Only timestamped lyrics are shown. */
  label: string;
}

const NONE: LyricsState = { lines: [], label: 'No lyrics' };

/** Time-synced lyrics for the current track (LRCLIB), backed by the shared lyrics service. */
export function useLyrics(title: string, artist: string, enabled: boolean): LyricsState {
  const [state, setState] = useState<LyricsState>(() => {
    const cached = getCachedLyrics(title, artist, { allowPlain: false });
    return cached && cached.lines.length > 0 ? { lines: cached.lines, label: 'Synced' } : NONE;
  });

  useEffect(() => {
    if (!enabled) return;
    const rawTitle = title.trim();
    const rawArtist = artist.trim();
    if (!rawTitle || rawTitle === 'No Media Playing') {
      setState(NONE);
      return;
    }
    const cached = getCachedLyrics(rawTitle, rawArtist, { allowPlain: false });
    if (cached) {
      setState(cached.lines.length > 0 ? { lines: cached.lines, label: 'Synced' } : NONE);
      return;
    }
    setState({ lines: [], label: 'Searching…' });
    const controller = new AbortController();
    fetchTrackLyrics(rawTitle, rawArtist, 0, controller.signal, { allowPlain: false })
      .then((result) => {
        if (controller.signal.aborted) return;
        setState(result.lines.length > 0 ? { lines: result.lines, label: 'Synced' } : NONE);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('[bento] lyrics lookup failed', error);
        setState(NONE);
      });
    return () => controller.abort();
  }, [title, artist, enabled]);

  return state;
}

/** Index of the line that is current at `position` seconds. */
export function activeLine(lines: readonly LyricLine[], position: number): number {
  return Math.max(0, findLyricIndexAt(lines, position));
}
