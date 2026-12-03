import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { usePanelOpen } from '../../../hooks/usePanelOpen';
import { mediaCycleRepeat, mediaToggleShuffle } from '../../../services/hostBridge';
import { useLive } from './live';
import { activeLine, type LyricLine, useLyrics } from './lyrics';
import { useTick } from './ticker';

/**
 * Playhead (seconds) advanced between host snapshots on the shell ticker so scrubbers move
 * smoothly even though the host reports a new position only a few times per second.
 */
export function useSmoothPosition(): number {
  const base = useLive((p) => p.effectivePosition);
  const playing = useLive((p) => p.isMusicPlaying);
  const anchor = useRef({ pos: base, at: performance.now() });
  const [pos, setPos] = useState(base);

  useEffect(() => {
    anchor.current = { pos: base, at: performance.now() };
    setPos(base);
  }, [base]);

  useTick((now) => {
    const a = anchor.current;
    const next = playing ? a.pos + Math.min(0.2, (now - a.at) / 1000) : a.pos;
    setPos((prev) => (Math.abs(prev - next) > 0.08 ? next : prev));
  });

  return pos;
}

/** Text that fades out, swaps and fades back in (the one-line lyric ticker). */
export function useSwapText(text: string): { text: string; swapping: boolean } {
  const [shown, setShown] = useState(text);
  const [swapping, setSwapping] = useState(false);

  useEffect(() => {
    if (text === shown) return;
    setSwapping(true);
    const id = window.setTimeout(() => {
      setShown(text);
      setSwapping(false);
    }, 180);
    return () => window.clearTimeout(id);
  }, [text, shown]);

  return { text: shown, swapping };
}

export interface MediaState {
  title: string;
  artist: string;
  album: string;
  source: string;
  playing: boolean;
  duration: number;
  position: number;
  lyrics: LyricLine[];
  lyricsLabel: string;
  lyricIndex: number;
  shuffle: boolean;
  repeat: boolean;
  hasArtwork: boolean;
  play: () => void;
  prev: () => void;
  next: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
}

export function useMediaState(): MediaState {
  const media = useLive((p) => p.media);
  const artwork = useLive((p) => p.resolvedArtwork);
  const playing = useLive((p) => p.isMusicPlaying);
  const duration = useLive((p) => p.effectiveDuration);
  const onPlayPause = useLive((p) => p.onPlayPause);
  const onPrev = useLive((p) => p.onPrev);
  const onNext = useLive((p) => p.onNext);
  const onSeek = useLive((p) => p.onSeek);
  const position = useSmoothPosition();
  const { settings } = useSettings();

  const title = media.title?.trim() || 'No media playing';
  const artist = media.artist?.trim() || '';
  const panelOpen = usePanelOpen();
  const lyrics = useLyrics(media.title ?? '', media.artist ?? '', panelOpen);
  const lyricPos = position - (settings.lyricOffsetMs ?? 0) / 1000;

  const [shuffle, setShuffle] = useState(Boolean(media.is_shuffle));
  const [repeat, setRepeat] = useState((media.auto_repeat ?? 0) > 0);
  useEffect(() => setShuffle(Boolean(media.is_shuffle)), [media.is_shuffle]);
  useEffect(() => setRepeat((media.auto_repeat ?? 0) > 0), [media.auto_repeat]);

  const toggleShuffle = useCallback(() => {
    mediaToggleShuffle()
      .then((value) => setShuffle((current) => (value === null ? !current : value)))
      .catch((error: unknown) => console.warn('[bento] shuffle toggle failed', error));
  }, []);

  const toggleRepeat = useCallback(() => {
    mediaCycleRepeat()
      .then((mode) => setRepeat(mode > 0))
      .catch((error: unknown) => console.warn('[bento] repeat cycle failed', error));
  }, []);

  return {
    title,
    artist,
    album: media.album?.trim() ?? '',
    source: media.source_app?.trim() ?? '',
    playing,
    duration,
    position,
    lyrics: lyrics.lines,
    lyricsLabel: lyrics.label,
    lyricIndex: activeLine(lyrics.lines, lyricPos),
    shuffle,
    repeat,
    hasArtwork: Boolean(artwork),
    play: onPlayPause,
    prev: onPrev,
    next: onNext,
    seek: onSeek,
    toggleShuffle,
    toggleRepeat,
  };
}
