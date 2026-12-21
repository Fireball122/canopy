import {
  Check,
  ChevronDown,
  ChevronUp,
  Disc,
  Globe,
  Headphones,
  Mic2,
  Music,
  Pause,
  Play,
  Radio,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CanopyMascot } from '../components/CanopyMascot';
import { SpectrumBars, SpectrumRing, SpectrumWave } from '../components/SpectrumVisuals';
import { useSettings } from '../context/SettingsContext';
import { useAlbumArt } from '../hooks/useAlbumArt';
import { usePanelOpen } from '../hooks/usePanelOpen';
import { FALLBACK_DURATION_SECS, usePlaybackClock } from '../hooks/usePlaybackClock';
import {
  type AudioDeviceInfo,
  type AudioSessionEntry,
  getAudioSessions,
  getMediaSessions,
  listAudioDevices,
  type MediaInfo,
  type MediaSessionItem,
  mediaCycleRepeat,
  mediaToggleShuffle,
  selectMediaSession,
  setAudioSessionMute,
  setAudioSessionVolume,
  setDefaultAudioDevice,
} from '../services/hostBridge';
import {
  fetchTrackLyrics,
  findLyricIndexAt,
  getCachedLyrics,
  type LyricsLookupResult,
} from '../services/lyrics';

interface LyricsState extends LyricsLookupResult {
  status: 'loading' | 'ready' | 'failed';
}

export interface MediaViewProps {
  media: MediaInfo;
  onPlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek?: (seconds: number) => void;
  onSelectSession?: (sessionId: string) => void;
  initialSubView?: 'main' | 'lyrics' | 'mixer';
}

const LYRICS_EMPTY_TEXT: Record<LyricsState['status'], string> = {
  loading: 'Looking up lyrics…',
  ready: 'No lyrics available for this track',
  failed: 'Could not reach the lyrics service',
};

function formatMediaTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function renderSessionIcon(appName?: string): React.ReactNode {
  const lower = (appName || '').toLowerCase();
  if (lower.includes('spotify')) {
    return <Radio className="w-3.5 h-3.5 text-[#a6e3a1]" strokeWidth={2} />;
  }
  if (lower.includes('feishin') || lower.includes('foobar') || lower.includes('musicbee')) {
    return <Headphones className="w-3.5 h-3.5 text-[#cba6f7]" strokeWidth={2} />;
  }
  if (
    lower.includes('chrome') ||
    lower.includes('edge') ||
    lower.includes('firefox') ||
    lower.includes('brave')
  ) {
    return <Globe className="w-3.5 h-3.5 text-[#89dceb]" strokeWidth={2} />;
  }
  return <Music className="w-3.5 h-3.5 text-[#cba6f7]" strokeWidth={2} />;
}

export const MediaView: React.FC<MediaViewProps> = ({
  media,
  onPlayPause,
  onPrev,
  onNext,
  onSeek,
  onSelectSession,
  initialSubView,
}) => {
  const { settings } = useSettings();
  const isPlaying = Boolean(media.is_playing);
  // Whether the Canopy panel is currently expanded: no point polling the host while closed.
  const panelOpen = usePanelOpen();

  // The dashboard already runs the shared playhead and hands it to us through `media.position_secs`;
  // re-anchoring here keeps this view correct even if it is ever mounted on its own.
  const [isDraggingScrubber, setIsDraggingScrubber] = useState<boolean>(false);
  const [sliderScrubSecs, setSliderScrubSecs] = useState<number | null>(null);
  const playbackClock = usePlaybackClock(media, { enabled: panelOpen, hold: isDraggingScrubber });

  const resolvedArtwork = useAlbumArt(media.title, media.artist, media.artwork_url);
  // Interactive Lyrics Toggle & Synced Lyrics state
  const [showLyrics, setShowLyrics] = useState<boolean>(false);
  const [lyrics, setLyrics] = useState<LyricsState>({
    lines: [],
    synced: false,
    status: 'loading',
  });
  const [isShuffle, setIsShuffle] = useState<boolean>(Boolean(media.is_shuffle));
  const [repeatMode, setRepeatMode] = useState<number>(media.auto_repeat ?? 0);

  useEffect(() => {
    if (typeof media.is_shuffle === 'boolean') {
      setIsShuffle(media.is_shuffle);
    }
    if (typeof media.auto_repeat === 'number') {
      setRepeatMode(media.auto_repeat);
    }
  }, [media.is_shuffle, media.auto_repeat]);

  const handleToggleShuffle = async () => {
    const previous = isShuffle;
    setIsShuffle(!previous);
    try {
      // The host answers with its authoritative state; null (fallback/no host) keeps the optimistic value.
      const hostShuffle = await mediaToggleShuffle();
      if (typeof hostShuffle === 'boolean') {
        setIsShuffle(hostShuffle);
      }
    } catch (error: unknown) {
      setIsShuffle(previous);
      console.error('Failed to toggle shuffle:', error);
    }
  };

  const handleCycleRepeat = async () => {
    const previous = repeatMode;
    setRepeatMode((previous + 1) % 3);
    try {
      const hostMode = await mediaCycleRepeat();
      if (typeof hostMode === 'number') {
        setRepeatMode(hostMode);
      }
    } catch (error: unknown) {
      setRepeatMode(previous);
      console.error('Failed to cycle repeat mode:', error);
    }
  };
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLyricItemRef = useRef<HTMLButtonElement | null>(null);

  // Active SMTC session switcher popover state
  const [sessionMenuOpen, setSessionMenuOpen] = useState<boolean>(false);
  const [fetchedSessions, setFetchedSessions] = useState<MediaSessionItem[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const sessionPopoverRef = useRef<HTMLDivElement | null>(null);

  // Per-application volume mixer state (polled only while the mixer panel is visible)
  const [showMixer, setShowMixer] = useState<boolean>(initialSubView === 'mixer');

  useEffect(() => {
    if (initialSubView === 'lyrics') {
      setShowLyrics(true);
      setShowMixer(false);
    } else if (initialSubView === 'mixer') {
      setShowMixer(true);
      setShowLyrics(false);
    }
  }, [initialSubView]);
  const [mixerSessions, setMixerSessions] = useState<AudioSessionEntry[]>([]);
  const [mixerLoading, setMixerLoading] = useState<boolean>(false);
  const mixerInFlightRef = useRef<boolean>(false);
  const mixerInteractionsRef = useRef<
    Map<string, { volume: number; muted: boolean; timestamp: number }>
  >(new Map());
  const mixerVolumeDebounceRef = useRef<Map<string, number>>(new Map());
  // Per-app mixer: poll host sessions only while the mixer panel is visible and the panel is
  // open. Skips a tick while the previous request is still in flight (no queueing).
  useEffect(() => {
    if (!showMixer || !panelOpen) return;
    let active = true;
    const pollSessions = async () => {
      if (mixerInFlightRef.current) return;
      mixerInFlightRef.current = true;
      try {
        const list = await getAudioSessions();
        if (active) {
          const now = Date.now();
          const cleanList = Array.isArray(list) ? list : [];
          const merged = cleanList.map((session) => {
            const pending = mixerInteractionsRef.current.get(session.id);
            if (pending && now - pending.timestamp < 2000) {
              if (
                Math.abs(session.volume - pending.volume) <= 1 &&
                session.muted === pending.muted
              ) {
                mixerInteractionsRef.current.delete(session.id);
                return session;
              }
              return { ...session, volume: pending.volume, muted: pending.muted };
            }
            if (pending && now - pending.timestamp >= 2000) {
              mixerInteractionsRef.current.delete(session.id);
            }
            return session;
          });
          setMixerSessions(merged);
          setMixerLoading(false);
        }
      } catch {
        if (active) setMixerLoading(false);
      } finally {
        mixerInFlightRef.current = false;
      }
    };
    setMixerLoading(true);
    void pollSessions();
    const timer = window.setInterval(pollSessions, 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showMixer, panelOpen]);

  const handleMixerVolume = (id: string, level: number) => {
    const clamped = Math.round(Math.min(100, Math.max(0, level)));
    mixerInteractionsRef.current.set(id, {
      volume: clamped,
      muted: false,
      timestamp: Date.now(),
    });
    setMixerSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, volume: clamped, muted: false } : s)),
    );

    // Immediate visual update + debounced host IPC to prevent flooding CoreAudio
    const existingTimer = mixerVolumeDebounceRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }
    const timerId = window.setTimeout(() => {
      mixerVolumeDebounceRef.current.delete(id);
      void setAudioSessionVolume(id, clamped).catch((error: unknown) => {
        console.error('Failed to set session volume:', error);
      });
    }, 25);
    mixerVolumeDebounceRef.current.set(id, timerId);
  };

  const handleMixerMute = (id: string, muted: boolean) => {
    const existing = mixerInteractionsRef.current.get(id);
    mixerInteractionsRef.current.set(id, {
      volume: existing?.volume ?? 100,
      muted,
      timestamp: Date.now(),
    });
    setMixerSessions((prev) => prev.map((s) => (s.id === id ? { ...s, muted } : s)));
    void setAudioSessionMute(id, muted).catch((error: unknown) => {
      console.error('Failed to set session mute:', error);
    });
  };
  // Load available SMTC sessions when popover opens or media updates
  useEffect(() => {
    if (!sessionMenuOpen && !media.source_app) return;
    let mounted = true;
    getMediaSessions()
      .then((list) => {
        if (mounted && Array.isArray(list) && list.length > 0) {
          setFetchedSessions(list);
        }
      })
      .catch((error: unknown) => {
        console.warn('Media sessions failed to load:', error);
      });
    return () => {
      mounted = false;
    };
  }, [media.source_app, sessionMenuOpen]);

  // Close session popover when clicking outside
  useEffect(() => {
    if (!sessionMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (sessionPopoverRef.current && !sessionPopoverRef.current.contains(e.target as Node)) {
        setSessionMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [sessionMenuOpen]);
  const [audioDevices, setAudioDevices] = useState<AudioDeviceInfo[]>([]);
  const [deviceDropdownOpen, setDeviceDropdownOpen] = useState(false);
  const deviceDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!panelOpen) return;
    void listAudioDevices()
      .then(setAudioDevices)
      .catch((error: unknown) => {
        console.warn('Failed to list audio devices:', error);
      });
  }, [panelOpen]);

  useEffect(() => {
    if (!deviceDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (deviceDropdownRef.current && !deviceDropdownRef.current.contains(e.target as Node)) {
        setDeviceDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [deviceDropdownOpen]);

  const sessions: MediaSessionItem[] = useMemo(() => {
    const base = media.sessions && media.sessions.length > 0 ? media.sessions : fetchedSessions;

    if (!selectedSessionId) return base;
    return base.map((item) => ({
      ...item,
      is_current: item.id === selectedSessionId,
    }));
  }, [media.sessions, fetchedSessions, selectedSessionId]);

  const currentSession = useMemo<MediaSessionItem | undefined>(() => {
    const active = sessions.find((s) => s?.is_current);
    if (active) return active;
    if (media.source_app) {
      const src = (media.source_app || '').toLowerCase();
      const matched = sessions.find(
        (s) => (s.app_name || '').toLowerCase() === src || (s.id || '').toLowerCase() === src,
      );
      if (matched) return matched;
    }
    return sessions[0];
  }, [sessions, media.source_app]);
  const smtcDuration = Number(media.duration_secs) || 0;
  const effectiveDuration = smtcDuration > 2.0 ? smtcDuration : FALLBACK_DURATION_SECS;
  const clampedPosition = Math.min(effectiveDuration, Math.max(0, playbackClock.position));
  const activePosition = sliderScrubSecs ?? clampedPosition;
  const progressPercent = Math.min(100, Math.max(0, (activePosition / effectiveDuration) * 100));

  const trackTitle = media.title?.trim() || 'No Media Playing';
  const trackArtist = media.artist?.trim() || 'Windows SMTC Audio';
  const trackAlbum = media.album?.trim() || '';

  const handleUserSeek = (targetSec: number) => {
    const clamped = Math.max(0, Math.min(effectiveDuration, targetSec));
    playbackClock.seek(clamped);
    onSeek?.(clamped);
  };
  // Read inside the lyrics lookup without restarting it whenever the length settles.
  const effectiveDurationRef = useRef<number>(effectiveDuration);
  effectiveDurationRef.current = effectiveDuration;

  useEffect(() => {
    const title = media.title?.trim() || '';
    const artist = media.artist?.trim() || '';
    const cached = getCachedLyrics(title, artist);
    if (cached) {
      setLyrics({ ...cached, status: 'ready' });
      return;
    }
    const controller = new AbortController();
    setLyrics({ lines: [], synced: false, status: 'loading' });
    fetchTrackLyrics(title, artist, effectiveDurationRef.current, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setLyrics({ ...found, status: 'ready' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('Lyrics lookup failed:', error);
        setLyrics({ lines: [], synced: false, status: 'failed' });
      });
    return () => controller.abort();
  }, [media.title, media.artist]);

  // Lyric highlight is a pure function of (clock position, user offset): a positive offset makes a
  // line light up later, compensating for whatever lag the source's timestamps carry.
  const lyricPosition = clampedPosition - (settings.lyricOffsetMs ?? 0) / 1000;
  // Plain lyrics carry no real timestamps, so no line may pretend to follow the song.
  const activeLyricIndex = lyrics.synced
    ? Math.max(0, findLyricIndexAt(lyrics.lines, lyricPosition))
    : -1;

  // Lyric motion gate: settings, panel visibility and transport state all have to agree before
  // anything animates.
  const lyricMotionEnabled = Boolean(settings.animationsEnabled) && panelOpen && isPlaying;

  // Smoothly center the active lyric line in the scrollable stage. Keyed on the active index only,
  // so the column never animates on every clock tick.
  useEffect(() => {
    if (!showLyrics || !panelOpen || activeLyricIndex < 0) return;
    const container = lyricsScrollRef.current;
    const item = activeLyricItemRef.current;
    if (!container || !item) return;
    const targetTop =
      item.offsetTop - container.offsetTop - container.clientHeight / 2 + item.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: lyricMotionEnabled ? 'smooth' : 'auto',
    });
  }, [activeLyricIndex, showLyrics, panelOpen, lyricMotionEnabled]);

  return (
    <div
      className="w-full h-full bento-card p-4 flex items-center justify-between gap-4 relative overflow-visible pointer-events-auto select-none"
      style={{
        background: 'var(--theme-card, rgba(255, 255, 255, 0.04))',
        borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
      }}
    >
      {/* ========================================================================= */}
      {/* COLUMN 1 (Left w-[210px]): Circular Vinyl + 40-Spoke Radial Visualizer    */}
      {/* ========================================================================= */}
      <div className="w-[210px] shrink-0 h-full flex flex-col items-center justify-center relative">
        <div className="relative w-[190px] h-[190px] flex items-center justify-center">
          {/* 40-Spoke Radial Visualizer: the live WASAPI loopback FFT bands drive the gauge */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <SpectrumRing size={190} playing={isPlaying} />
          </div>

          {/* Circular Rotating Album Thumbnail / Stylized Vinyl Disc at Center */}
          <button
            type="button"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={onPlayPause}
            className={`relative w-[114px] h-[114px] rounded-full overflow-hidden flex items-center justify-center border-2 shadow-[0_8px_28px_rgba(0,0,0,0.45)] pointer-events-auto cursor-pointer ${
              isPlaying ? 'animate-vinyl-spin' : ''
            }`}
            style={{
              borderColor: 'var(--theme-accent)',
              background: 'var(--theme-card)',
            }}
            title={isPlaying ? 'Click to pause' : 'Click to play'}
          >
            {resolvedArtwork ? (
              <>
                <img
                  src={resolvedArtwork}
                  alt={trackTitle}
                  className="w-full h-full object-cover"
                />
                <div className="absolute w-5 h-5 rounded-full bg-[#11111b]/90 border border-white/25 shadow-inner flex items-center justify-center">
                  <div
                    className="w-2 h-2 rounded-full"
                    style={{ background: 'var(--theme-accent)' }}
                  />
                </div>
              </>
            ) : (
              <>
                {/* Stylized Vinyl Record Grooves */}
                <div className="absolute inset-2.5 rounded-full border border-white/[0.08]" />
                <div className="absolute inset-5 rounded-full border border-white/[0.07]" />
                <div className="absolute inset-8 rounded-full border border-white/[0.06]" />
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center shadow-inner"
                  style={{
                    background:
                      'linear-gradient(135deg, var(--theme-accent) 0%, var(--theme-accent-warm, var(--theme-accent)) 100%)',
                  }}
                >
                  <Disc
                    className="w-5 h-5"
                    style={{ color: 'var(--theme-on-accent, #11111b)' }}
                    strokeWidth={2.2}
                  />
                </div>
              </>
            )}
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* COLUMN 2 (Center flex-1): Header + [ Lyrics ] Toggle | Controls / Lyrics  */}
      {/* ========================================================================= */}
      <div className="flex-1 min-w-0 h-full flex flex-col justify-between py-1 px-2 relative overflow-hidden">
        {/* Center Header: Track Metadata + [ Lyrics ] Toggle Pill */}
        <div className="w-full flex items-start justify-between gap-2 z-20">
          <div className="min-w-0 flex-1 text-left pl-1">
            <h2
              className="text-base font-bold tracking-tight truncate"
              style={{ color: 'var(--theme-text-primary)' }}
            >
              {trackTitle}
            </h2>
            <p
              className="text-xs font-medium truncate"
              style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.75))' }}
              title={trackAlbum ? `${trackArtist} — ${trackAlbum}` : trackArtist}
            >
              {trackArtist}
              {trackAlbum ? ` • ${trackAlbum}` : ''}
            </p>
          </div>

          <div className="shrink-0 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSessionMenuOpen(false);
                setShowMixer(false);
                setShowLyrics((prev) => !prev);
              }}
              aria-pressed={showLyrics}
              className="shrink-0 px-3 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1.5 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 hover:scale-105 active:scale-95 pointer-events-auto cursor-pointer"
              style={
                showLyrics
                  ? {
                      background: 'var(--theme-accent)',
                      borderColor: 'var(--theme-accent)',
                      color: 'var(--theme-on-accent, #111)',
                    }
                  : {
                      background: 'var(--theme-track)',
                      borderColor: 'var(--theme-border)',
                      color: 'var(--theme-text-primary)',
                    }
              }
              title={showLyrics ? 'Return to transport controls' : 'Show time-synced lyrics'}
            >
              <Mic2 className="w-3.5 h-3.5" strokeWidth={2.1} />
              <span>Lyrics</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSessionMenuOpen(false);
                setShowLyrics(false);
                setShowMixer((prev) => !prev);
              }}
              aria-pressed={showMixer}
              className="shrink-0 px-3 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1.5 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 hover:scale-105 active:scale-95 pointer-events-auto cursor-pointer"
              style={
                showMixer
                  ? {
                      background: 'var(--theme-accent)',
                      borderColor: 'var(--theme-accent)',
                      color: 'var(--theme-on-accent, #111)',
                    }
                  : {
                      background: 'var(--theme-track)',
                      borderColor: 'var(--theme-border)',
                      color: 'var(--theme-text-primary)',
                    }
              }
              title={showMixer ? 'Close volume mixer' : 'Open per-app volume mixer'}
            >
              <Sliders className="w-3.5 h-3.5" strokeWidth={2.1} />
              <span>Mixer</span>
            </button>
          </div>
        </div>

        {/* Animated Dual Stage: Transport Controls <-> Time-Synced Lyrics */}
        <div className="relative flex-1 w-full min-h-0 flex items-center justify-center mt-1">
          {/* STAGE A: Transport Controls, Scrub Bar & Session Switcher */}
          <div
            className={`w-full h-full flex flex-col items-center justify-center gap-3 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-300 ease-out ${
              showLyrics || showMixer
                ? 'opacity-0 translate-y-2 pointer-events-none hidden'
                : 'opacity-100 translate-y-0 pointer-events-auto relative z-10'
            }`}
          >
            {/* Large Transport Buttons: Previous (|<), Circular Play/Pause (( > )), Next (>|) */}
            {/* Transport Row: Shuffle, Previous, Play/Pause, Next, Repeat */}
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleToggleShuffle}
                className={`w-8 h-8 rounded-full flex items-center justify-center border transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:scale-105 active:scale-95 pointer-events-auto cursor-pointer ${
                  isShuffle ? 'shadow-sm' : 'opacity-85 hover:opacity-100'
                }`}
                style={{
                  background: isShuffle ? 'var(--theme-track)' : 'transparent',
                  borderColor: isShuffle ? 'var(--theme-accent)' : 'var(--theme-border)',
                  color: isShuffle ? 'var(--theme-accent)' : 'var(--theme-text-secondary)',
                }}
                title={isShuffle ? 'Shuffle is On' : 'Shuffle is Off'}
              >
                <Shuffle className="w-3.5 h-3.5" strokeWidth={2} />
              </button>

              <button
                type="button"
                onClick={onPrev}
                className="w-10 h-10 rounded-full flex items-center justify-center border transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:scale-105 active:scale-95 pointer-events-auto cursor-pointer"
                style={{
                  background: 'var(--theme-track)',
                  borderColor: 'var(--theme-border)',
                  color: 'var(--theme-text-primary)',
                }}
                title="Previous Track"
              >
                <SkipBack className="w-4 h-4 fill-current" strokeWidth={2} />
              </button>

              <button
                type="button"
                onClick={onPlayPause}
                className="w-13 h-13 p-3.5 rounded-full flex items-center justify-center shadow-lg transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:scale-105 hover:brightness-110 active:scale-95 pointer-events-auto cursor-pointer"
                style={{
                  background: 'var(--theme-accent)',
                  color: 'var(--theme-on-accent, #111)',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
                }}
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" strokeWidth={2.4} />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" strokeWidth={2.4} />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                className="w-10 h-10 rounded-full flex items-center justify-center border transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:scale-105 active:scale-95 pointer-events-auto cursor-pointer"
                style={{
                  background: 'var(--theme-track)',
                  borderColor: 'var(--theme-border)',
                  color: 'var(--theme-text-primary)',
                }}
                title="Next Track"
              >
                <SkipForward className="w-4 h-4 fill-current" strokeWidth={2} />
              </button>

              <button
                type="button"
                onClick={handleCycleRepeat}
                className={`w-8 h-8 rounded-full flex items-center justify-center border transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:scale-105 active:scale-95 pointer-events-auto cursor-pointer relative ${
                  repeatMode > 0 ? 'shadow-sm' : 'opacity-85 hover:opacity-100'
                }`}
                style={{
                  background: repeatMode > 0 ? 'var(--theme-track)' : 'transparent',
                  borderColor: repeatMode > 0 ? 'var(--theme-accent)' : 'var(--theme-border)',
                  color: repeatMode > 0 ? 'var(--theme-accent)' : 'var(--theme-text-secondary)',
                }}
                title={
                  repeatMode === 2
                    ? 'Repeat All'
                    : repeatMode === 1
                      ? 'Repeat Current Track'
                      : 'Repeat Off'
                }
              >
                <Repeat className="w-3.5 h-3.5" strokeWidth={2} />
                {repeatMode === 1 && (
                  <span
                    className="absolute text-[10px] font-bold font-mono -top-1 -right-1 px-1 rounded-full"
                    style={{
                      background: 'var(--theme-accent)',
                      color: 'var(--theme-on-accent, #11111b)',
                    }}
                  >
                    1
                  </span>
                )}
              </button>
            </div>

            {/* Interactive Horizontal Scrub Bar with Left Current Time & Right Duration */}
            <div className="w-full max-w-[330px] flex items-center gap-2.5">
              <span
                className="text-[11px] font-mono tabular-nums w-9 text-right shrink-0"
                style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
              >
                {formatMediaTime(activePosition)}
              </span>

              <input
                type="range"
                aria-label="Seek"
                min={0}
                max={effectiveDuration}
                value={activePosition}
                onPointerDown={() => setIsDraggingScrubber(true)}
                onPointerUp={(e) => {
                  setIsDraggingScrubber(false);
                  const target = Number((e.target as HTMLInputElement).value);
                  setSliderScrubSecs(null);
                  handleUserSeek(target);
                }}
                onPointerCancel={() => {
                  setIsDraggingScrubber(false);
                  setSliderScrubSecs(null);
                }}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (isDraggingScrubber) {
                    setSliderScrubSecs(next);
                  } else {
                    // Keyboard changes (arrows/Home/End) have no pointerup to commit them;
                    // previously they froze the playhead at the preview value forever.
                    handleUserSeek(next);
                  }
                }}
                className="caelestia-slider flex-1 h-1.5 rounded-full pointer-events-auto cursor-pointer"
                style={{
                  background: `linear-gradient(to right, var(--theme-accent) 0%, var(--theme-accent-warm, var(--theme-accent)) ${progressPercent}%, var(--theme-track) ${progressPercent}%, var(--theme-track) 100%)`,
                }}
              />
              <span
                className="text-[11px] font-mono tabular-nums w-9 shrink-0"
                style={{ color: 'var(--theme-text-secondary)' }}
              >
                {formatMediaTime(effectiveDuration)}
              </span>
            </div>

            {/* Alternate Audio Visualizer Modes (Linear Bars vs Oscilloscope Wave) */}
            {settings.visualizerStyle === 'bars' && (
              <SpectrumBars count={32} className="w-full max-w-[330px] h-9 gap-1 px-1 pt-1.5" />
            )}

            {settings.visualizerStyle === 'wave' && (
              <div className="w-full max-w-[330px] h-9">
                <SpectrumWave
                  playing={isPlaying}
                  running={panelOpen && !showLyrics && !showMixer}
                />
              </div>
            )}

            {/* Active Session Switcher Capsule + Popover Dropdown */}
            <div ref={sessionPopoverRef} className="relative flex flex-col items-center">
              <button
                type="button"
                onClick={() => setSessionMenuOpen((prev) => !prev)}
                className="px-3.5 py-1.5 rounded-full border flex items-center gap-2 text-xs font-semibold transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:scale-[1.02] active:scale-95 pointer-events-auto cursor-pointer"
                style={{
                  background: 'var(--theme-track, rgba(255, 255, 255, 0.06))',
                  borderColor: sessionMenuOpen
                    ? 'var(--theme-accent, #cba6f7)'
                    : 'var(--theme-border, rgba(255, 255, 255, 0.1))',
                  color: 'var(--theme-text-primary, #cdd6f4)',
                }}
                title="Switch active Windows SMTC media session"
              >
                {renderSessionIcon(currentSession?.app_name)}
                <span className="truncate max-w-[130px]">
                  {currentSession?.app_name || media.source_app || 'System Audio'}
                </span>
                {sessionMenuOpen ? (
                  <ChevronUp
                    className="w-3.5 h-3.5"
                    style={{ color: 'var(--theme-accent, #cba6f7)' }}
                    strokeWidth={2}
                  />
                ) : (
                  <ChevronDown
                    className="w-3.5 h-3.5"
                    style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
                    strokeWidth={2}
                  />
                )}
              </button>

              {/* Popover Dropdown List */}
              {sessionMenuOpen && (
                <div
                  className="absolute bottom-full mb-2 w-[240px] rounded-2xl p-1.5 border shadow-2xl z-40 backdrop-blur-xl pointer-events-auto"
                  style={{
                    background: 'var(--theme-bg, rgba(20, 20, 28, 0.96))',
                    borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.12))',
                  }}
                >
                  <div
                    className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-widest border-b mb-1 flex items-center justify-between"
                    style={{
                      color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.65))',
                      borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
                    }}
                  >
                    <span>Active SMTC Sessions</span>
                    <span>{sessions.length} sources</span>
                  </div>

                  <div className="space-y-1 max-h-[140px] overflow-y-auto">
                    {sessions.length === 0 && (
                      <p
                        className="px-2.5 py-2 text-[11px] font-normal"
                        style={{ color: 'var(--theme-text-secondary)' }}
                      >
                        No app is playing media right now
                      </p>
                    )}
                    {sessions.map((session) => {
                      const isCurrent = session.id === (currentSession?.id ?? '');
                      return (
                        <button
                          key={session.id}
                          onClick={async () => {
                            setSelectedSessionId(session.id);
                            setSessionMenuOpen(false);
                            try {
                              await selectMediaSession(session.id);
                            } catch {
                              // Ignore if running in browser preview
                            }
                            onSelectSession?.(session.id);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left transition-[color,background-color,border-color,opacity,transform,box-shadow] pointer-events-auto cursor-pointer"
                          style={{
                            background: isCurrent
                              ? 'var(--theme-track, rgba(203, 166, 247, 0.16))'
                              : 'transparent',
                            color: 'var(--theme-text-primary, #cdd6f4)',
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {renderSessionIcon(session.app_name)}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                {session.app_name}
                              </div>
                              <div
                                className="text-[10px] truncate"
                                style={{
                                  color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.65))',
                                }}
                              >
                                {session.title || 'Ready for playback'}
                              </div>
                            </div>
                          </div>
                          {isCurrent && (
                            <Check
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: 'var(--theme-accent, #cba6f7)' }}
                              strokeWidth={2.5}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* STAGE B: Scrollable Time-Synced Lyrics View */}
          <div
            className={`w-full h-full rounded-xl border px-3 py-2 flex flex-col justify-between transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-300 ease-out backdrop-blur-xl z-20 ${
              showLyrics
                ? 'opacity-100 translate-y-0 pointer-events-auto relative'
                : 'opacity-0 translate-y-2 pointer-events-none hidden'
            }`}
            style={{
              background: 'var(--theme-bg, rgba(24, 23, 28, 0.95))',
              borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.12))',
            }}
          >
            <div
              ref={lyricsScrollRef}
              className={`flex-1 overflow-y-auto space-y-1.5 pr-1 py-2 ${
                showLyrics ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              {lyrics.lines.length === 0 ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-center px-4 py-6 gap-1.5">
                  <Mic2
                    className="w-5 h-5 opacity-45"
                    style={{ color: 'var(--theme-accent, #cba6f7)' }}
                    strokeWidth={1.8}
                  />
                  <p
                    className="text-xs font-medium"
                    style={{
                      color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))',
                    }}
                  >
                    {LYRICS_EMPTY_TEXT[lyrics.status]}
                  </p>
                </div>
              ) : (
                lyrics.lines.map((line, index) => {
                  const isActive = index === activeLyricIndex;
                  const isPast = lyrics.synced && index < activeLyricIndex;
                  // The line that just became active rises in. The class only ever sits on the
                  // active line, so a clock tick cannot restart the animation.
                  const riseIn = isActive && lyricMotionEnabled;
                  return (
                    <button
                      key={`${line.time}-${index}`}
                      ref={isActive ? activeLyricItemRef : null}
                      type="button"
                      disabled={!lyrics.synced}
                      onClick={() => {
                        handleUserSeek(line.time);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 flex items-center justify-between gap-2 pointer-events-auto cursor-pointer disabled:cursor-default ${
                        isActive
                          ? 'font-bold scale-[1.01]'
                          : isPast
                            ? 'opacity-45 hover:opacity-80'
                            : 'opacity-70 hover:opacity-100'
                      }${riseIn ? ' canopy-lyric-active' : ''}`}
                      style={{
                        ...(isActive
                          ? {
                              background: 'var(--theme-track, rgba(203, 166, 247, 0.14))',
                              color: 'var(--theme-accent, #cba6f7)',
                            }
                          : {
                              color: 'var(--theme-text-primary, #cdd6f4)',
                            }),
                        ...(riseIn
                          ? {
                              animationDuration: `${Math.max(120, Math.min(600, settings.animationDurationMs))}ms`,
                            }
                          : {}),
                      }}
                      title={lyrics.synced ? `Jump to ${formatMediaTime(line.time)}` : undefined}
                    >
                      <span className="text-xs leading-snug">{line.text}</span>
                      {lyrics.synced && (
                        <span
                          className="text-[10px] font-mono tabular-nums shrink-0 opacity-75"
                          style={{
                            color: isActive
                              ? 'var(--theme-accent, #cba6f7)'
                              : 'var(--theme-text-secondary, rgba(205, 214, 244, 0.6))',
                          }}
                        >
                          {formatMediaTime(line.time)}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div
              className="pt-1.5 border-t flex items-center justify-between text-[10px] font-mono"
              style={{
                borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.06))',
                color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.65))',
              }}
            >
              <span>
                {lyrics.lines.length === 0
                  ? 'LRCLIB'
                  : lyrics.synced
                    ? 'LRCLIB synced'
                    : 'LRCLIB lyrics, not timed'}
              </span>
              <span className="tabular-nums">
                {formatMediaTime(clampedPosition)} / {formatMediaTime(effectiveDuration)}
              </span>
            </div>
          </div>

          {/* STAGE C: Per-app volume mixer overlay, polled only while visible */}
          {showMixer && (
            <div
              className="absolute inset-0 z-30 rounded-xl border px-3 py-2.5 flex flex-col pointer-events-auto backdrop-blur-xl shadow-2xl"
              style={{
                background: 'var(--theme-bg, rgba(24, 23, 28, 0.95))',
                borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.12))',
              }}
            >
              <div
                className="flex items-center justify-between pb-1.5 mb-1 border-b text-[10px] font-mono uppercase tracking-widest relative"
                style={{
                  color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.65))',
                  borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
                }}
              >
                <span>Volume Mixer</span>
                <div className="flex items-center gap-2">
                  {audioDevices.length > 0 && (
                    <div className="relative" ref={deviceDropdownRef}>
                      <button
                        type="button"
                        onClick={() => setDeviceDropdownOpen((o) => !o)}
                        className="flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium tracking-normal hover:border-[var(--theme-accent)] transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer pointer-events-auto"
                        style={{
                          borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.12))',
                          background: 'var(--theme-track, rgba(255, 255, 255, 0.04))',
                          color: 'var(--theme-text-primary, #cdd6f4)',
                        }}
                        title="Switch default audio output device"
                      >
                        <Headphones className="w-2.5 h-2.5 text-[var(--theme-accent)]" />
                        <span className="truncate max-w-[84px]">
                          {audioDevices.find((d) => d.is_default)?.name || 'Audio Output'}
                        </span>
                        <ChevronDown className="w-2 h-2 opacity-60" />
                      </button>
                      {deviceDropdownOpen && (
                        <div
                          className="absolute right-0 top-full mt-1 w-52 p-1 rounded-lg border shadow-xl z-50 backdrop-blur-xl"
                          style={{
                            background: 'var(--theme-bg, #1e1e2e)',
                            borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.12))',
                          }}
                        >
                          <div className="text-[10px] uppercase tracking-wider px-2 py-1 text-[var(--theme-text-secondary)] font-mono border-b border-[var(--theme-border)]">
                            Select Output Device
                          </div>
                          <div className="max-h-36 overflow-y-auto space-y-0.5 mt-1">
                            {audioDevices.map((dev) => (
                              <button
                                key={dev.id}
                                type="button"
                                onClick={async () => {
                                  setDeviceDropdownOpen(false);
                                  try {
                                    await setDefaultAudioDevice(dev.id);
                                    setAudioDevices(await listAudioDevices());
                                  } catch {
                                    // Host failure is surfaced by the bridge-error toast.
                                  }
                                }}
                                className="w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between hover:bg-[var(--theme-track)] transition-colors cursor-pointer pointer-events-auto"
                                style={{
                                  color: dev.is_default
                                    ? 'var(--theme-accent)'
                                    : 'var(--theme-text-primary)',
                                  fontWeight: dev.is_default ? 600 : 400,
                                }}
                              >
                                <span className="truncate">{dev.name}</span>
                                {dev.is_default && <Check className="w-3 h-3 shrink-0 ml-1" />}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <span>{mixerSessions.length} apps</span>
                </div>
              </div>

              {mixerSessions.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5">
                  <Sliders
                    className="w-5 h-5 opacity-45"
                    style={{ color: 'var(--theme-accent, #cba6f7)' }}
                    strokeWidth={1.8}
                  />
                  <p
                    className="text-xs font-medium"
                    style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.72))' }}
                  >
                    {mixerLoading ? 'Loading audio sessions…' : 'No active audio sessions'}
                  </p>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                  {mixerSessions.map((session) => (
                    <div key={session.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleMixerMute(session.id, !session.muted)}
                        className="w-6 h-6 shrink-0 rounded-md flex items-center justify-center border transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:scale-105 active:scale-95 pointer-events-auto cursor-pointer"
                        style={{
                          background: session.muted
                            ? 'var(--theme-accent, #cba6f7)'
                            : 'transparent',
                          borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.12))',
                          color: session.muted
                            ? 'var(--theme-on-accent, #11111b)'
                            : 'var(--theme-text-primary, #cdd6f4)',
                        }}
                        title={session.muted ? `Unmute ${session.name}` : `Mute ${session.name}`}
                      >
                        {session.muted ? (
                          <VolumeX className="w-3 h-3" strokeWidth={2} />
                        ) : (
                          <Volume2 className="w-3 h-3" strokeWidth={2} />
                        )}
                      </button>
                      {session.icon_data_url && (
                        <img
                          src={session.icon_data_url}
                          alt={session.name}
                          className="w-4 h-4 rounded shrink-0 object-contain"
                        />
                      )}
                      <span
                        className="w-[74px] shrink-0 text-[11px] font-medium truncate"
                        title={session.name}
                        style={{ color: 'var(--theme-text-primary, #cdd6f4)' }}
                      >
                        {session.name}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(session.volume)}
                        onChange={(e) => handleMixerVolume(session.id, Number(e.target.value))}
                        className="flex-1 h-1.5 rounded-full pointer-events-auto cursor-pointer"
                        style={{
                          background: `linear-gradient(to right, var(--theme-accent, #cba6f7) 0%, #89dceb ${Math.round(
                            session.volume,
                          )}%, var(--theme-track, rgba(255,255,255,0.14)) ${Math.round(
                            session.volume,
                          )}%, var(--theme-track, rgba(255,255,255,0.14)) 100%)`,
                          opacity: session.is_active ? 1 : 0.55,
                        }}
                        title={`${session.name} — ${Math.round(session.volume)}%`}
                      />
                      <span
                        className="w-8 shrink-0 text-right text-[10px] font-mono tabular-nums"
                        style={{ color: 'var(--theme-text-secondary, rgba(205, 214, 244, 0.7))' }}
                      >
                        {Math.round(session.volume)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* COLUMN 3 (Right w-[205px]): Natural Music-Reactive Mascot / Custom GIF    */}
      {/* COLUMN 3 (Right w-[205px]): Natural Music-Reactive Mascot / Custom GIF (toggleable) */}
      {settings.mascotMode !== 'none' && (
        <div className="w-[205px] shrink-0 h-full flex items-center justify-center relative overflow-visible">
          <CanopyMascot
            isPlaying={isPlaying}
            showSleepZzz={true}
            showAmbientGlow={true}
            className="w-[185px] h-[140px] transition-transform duration-200"
          />
        </div>
      )}
    </div>
  );
};
