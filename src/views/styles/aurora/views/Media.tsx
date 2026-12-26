import type React from 'react';
import { type CSSProperties, Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  type MediaInfo,
  mediaCycleRepeat,
  mediaToggleShuffle,
} from '../../../../services/hostBridge';
import { useMotionEnabled } from '../../motion';
import { css } from '../color';
import { Ic } from '../icons';
import { useCanvasView, useFrame, useParallax, useValueStore, type ValueStore } from '../runtime';
import { Slider } from '../Slider';
import { type AuroraHandlers, fmtTime, rise, type ToastFn } from '../shared';
import type { LyricsState } from '../useLyrics';
import { Lyrics } from './Lyrics';
import { Mixer } from './Mixer';

export type MediaPanel = 'lyrics' | 'mixer';

export interface MediaViewProps {
  media: MediaInfo;
  artwork: string | null;
  playing: boolean;
  duration: number;
  position: ValueStore<number>;
  handlers: AuroraHandlers;
  lyrics: LyricsState;
  panel: MediaPanel;
  onPanel: (panel: MediaPanel) => void;
  volume: number;
  micVolume: number;
  micMuted: boolean;
  brightness: number;
  toast: ToastFn;
}

/** Cross-fading cover: two stacked images, the incoming one fades in over the outgoing one. */
const CoverDisc: React.FC<{ artwork: string | null; playing: boolean; trackKey: string }> = ({
  artwork,
  playing,
  trackKey,
}) => {
  const { settings } = useSettings();
  const motion = useMotionEnabled(settings.animationsEnabled);
  const discRef = useRef<HTMLDivElement>(null);
  const [covers, setCovers] = useState<{ urls: [string | null, string | null]; on: 0 | 1 }>({
    urls: [artwork, null],
    on: 0,
  });

  useEffect(() => {
    setCovers((prev) => {
      if (prev.urls[prev.on] === artwork) return prev;
      const on: 0 | 1 = prev.on === 0 ? 1 : 0;
      const urls: [string | null, string | null] = [prev.urls[0], prev.urls[1]];
      urls[on] = artwork;
      return { urls, on };
    });
  }, [artwork]);

  // The disc settles in whenever the track changes (not on the very first paint).
  const seen = useRef(trackKey);
  useEffect(() => {
    if (seen.current === trackKey) return;
    seen.current = trackKey;
    if (!motion) return;
    discRef.current?.animate(
      [
        { transform: 'scale(.9) rotate(-6deg)', opacity: 0.6 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 800, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
  }, [trackKey, motion]);

  const glowRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLCanvasElement>(null);
  const view = useCanvasView(ringRef);

  useFrame((engine) => {
    const glow = glowRef.current;
    if (glow) {
      glow.style.transform = `scale(${1 + engine.bass * 0.12})`;
      glow.style.opacity = String(0.5 + engine.bass * 0.5);
    }
    const v = view.current;
    if (!v) return;
    const { ctx, w, h } = v;
    const cx = w / 2;
    const cy = h / 2;
    const R = 88;
    const N = 72;
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createConicGradient(-Math.PI / 2, cx, cy);
    [0, 1, 2, 3, 0].forEach((k, i) => {
      g.addColorStop(i / 4, css(engine.cur.vis[k]));
    });
    ctx.strokeStyle = g;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.2;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2 - Math.PI / 2;
      const u = Math.abs(((k / N + 0.5) % 1) - 0.5) * 2; // 0 at the top .. 1 at the bottom
      const bin = Math.floor((1 - u) * (engine.fft.length - 1) * 0.9);
      const val = engine.fft[bin];
      const len = 3 + val * 30;
      const r0 = R + 7;
      const r1 = r0 + len;
      ctx.globalAlpha = 0.55 + val * 0.45;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  });

  const coverVar = artwork
    ? ({ '--au-cover': `url(${JSON.stringify(artwork)})` } as CSSProperties)
    : undefined;

  return (
    <>
      <canvas className="au-m-viz" ref={ringRef} aria-hidden="true" tabIndex={-1} />
      <div className="au-cglow" ref={glowRef} style={coverVar} />
      <div
        className="au-cdisc"
        ref={discRef}
        style={{ '--au-spin': playing ? 'running' : 'paused' } as CSSProperties}
      >
        <div className="spinner">
          {covers.urls[0] && (
            <img className={covers.on === 0 ? 'on' : undefined} src={covers.urls[0]} alt="" />
          )}
          {covers.urls[1] && (
            <img className={covers.on === 1 ? 'on' : undefined} src={covers.urls[1]} alt="" />
          )}
        </div>
        <i className="hole" />
      </div>
    </>
  );
};

const TITLE_MAX_PX = 46;
const TITLE_MIN_PX = 28;
const TITLE_LINE = 1.08;

/**
 * Kinetic title: letters rise in one by one. The text wraps by word and steps down in size until
 * it fits two lines; only when it still cannot (very long titles) does it become a single line
 * that glides back and forth so every character can be read.
 */
const KineticTitle: React.FC<{ text: string }> = ({ text }) => {
  const ref = useRef<HTMLHeadingElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [scroll, setScroll] = useState<{ over: number; secs: number } | null>(null);
  useParallax(ref, -3);
  useLayoutEffect(() => {
    const el = ref.current;
    const inner = innerRef.current;
    if (!el || !inner) return;
    el.classList.remove('mq'); // effects can re-run (StrictMode): always measure in wrap mode
    let fs = TITLE_MAX_PX;
    el.style.fontSize = `${fs}px`;
    const lines = () => Math.round(el.offsetHeight / (fs * TITLE_LINE));
    while (lines() > 2 && fs > TITLE_MIN_PX) {
      fs -= 2;
      el.style.fontSize = `${fs}px`;
    }
    if (lines() <= 2) return;
    el.classList.add('mq');
    const over = inner.scrollWidth - el.clientWidth;
    if (over > 1) setScroll({ over, secs: 1.5 + over / 60 });
  }, []);

  let k = 0;
  const words = text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const letters = [...word].map((ch, i) => ({ ch, key: `${i}${ch}`, k: k + i }));
      k += letters.length + 1;
      return { word, letters };
    });

  return (
    <h1
      className={`au-m-title${scroll ? ' mq' : ''}`}
      ref={ref}
      title={text}
      aria-label={text}
      style={
        scroll
          ? ({ '--over': `${scroll.over}px`, '--mq-dur': `${scroll.secs}s` } as CSSProperties)
          : undefined
      }
    >
      <span className="au-mq-in" ref={innerRef} aria-hidden="true">
        {words.map((w, wi) => (
          <Fragment key={`${wi}${w.word}`}>
            {wi > 0 && ' '}
            <span className="au-w">
              {w.letters.map((l) => (
                <span className="au-k" key={l.key} style={{ '--k': l.k } as CSSProperties}>
                  {l.ch}
                </span>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </h1>
  );
};

const Scrubber: React.FC<{
  position: ValueStore<number>;
  duration: number;
  onSeek: (seconds: number) => void;
}> = ({ position, duration, onSeek }) => {
  const pos = useValueStore(position);
  const [scrub, setScrub] = useState<number | null>(null);
  const shownPos = scrub === null || duration === 0 ? pos : scrub * duration;
  const p = duration > 0 ? Math.min(1, Math.max(0, shownPos / duration)) : 0;
  return (
    <div className="au-m-scrub au-rise" style={rise(4)}>
      <span>{fmtTime(shownPos)}</span>
      <Slider
        value={p}
        label="Seek"
        step={5 / Math.max(1, duration)}
        valueText={
          duration > 0 ? `${fmtTime(shownPos)} of ${fmtTime(duration)}` : fmtTime(shownPos)
        }
        onInput={(v) => duration > 0 && setScrub(v)}
        onCommit={(v) => {
          setScrub(null);
          onSeek(v * duration);
        }}
      />
      <span>{duration > 0 ? fmtTime(duration) : '–:––'}</span>
    </div>
  );
};

const stripExe = (name: string): string => name.replace(/\.exe$/i, '');

export const MediaView: React.FC<MediaViewProps> = ({
  media,
  artwork,
  playing,
  duration,
  position,
  handlers,
  lyrics,
  panel,
  onPanel,
  volume,
  micVolume,
  micMuted,
  brightness,
  toast,
}) => {
  const { settings } = useSettings();
  const hasTrack = Boolean(media.title) && media.title !== 'No Media Playing';
  const title = hasTrack ? media.title : 'Nothing playing';
  const trackKey = `${media.title}|${media.artist}`;
  const coverRef = useRef<HTMLDivElement>(null);
  useParallax(coverRef, 7);

  const [shuffle, setShuffle] = useState<boolean>(Boolean(media.is_shuffle));
  const [repeat, setRepeat] = useState<number>(media.auto_repeat ?? 0);
  useEffect(() => setShuffle(Boolean(media.is_shuffle)), [media.is_shuffle]);
  useEffect(() => setRepeat(media.auto_repeat ?? 0), [media.auto_repeat]);

  const onShuffle = async () => {
    try {
      const next = await mediaToggleShuffle();
      setShuffle(next);
      toast(`Shuffle ${next ? 'on' : 'off'}`);
    } catch (err) {
      console.warn('[aurora] shuffle toggle failed', err);
      toast('Shuffle unavailable');
    }
  };
  const onRepeat = async () => {
    try {
      const mode = await mediaCycleRepeat();
      setRepeat(mode);
      toast(mode === 0 ? 'Repeat off' : mode === 1 ? 'Repeat track' : 'Repeat list');
    } catch (err) {
      console.warn('[aurora] repeat cycle failed', err);
      toast('Repeat unavailable');
    }
  };

  const sessions = media.sessions ?? [];
  const current = sessions.findIndex((s) => s.is_current);
  const other =
    sessions.length > 1 ? sessions[(Math.max(0, current) + 1) % sessions.length] : undefined;
  const source = stripExe(media.source_app || 'Media');

  let lyricChip = 'No lyrics';
  if (lyrics.status === 'ready') lyricChip = lyrics.synced ? 'Synced lyrics' : 'Lyrics';
  else if (lyrics.status === 'loading') lyricChip = 'Finding lyrics';

  return (
    <>
      <div className="au-m-cover au-rise" style={rise(0)} ref={coverRef}>
        <div className="au-m-cv">
          <CoverDisc artwork={artwork} playing={playing} trackKey={trackKey} />
        </div>
      </div>

      <div className="au-m-info au-rise" style={rise(1)}>
        <div className="au-eyebrow">
          <span className="au-live-dot" />
          <span>{playing ? 'Now playing' : 'Paused'}</span>
        </div>
        <div className="au-m-album" title={hasTrack ? media.album || source : undefined}>
          {hasTrack ? media.album || source : 'Start something in your player'}
        </div>
        <div className="au-m-chips">
          <span className="au-chip">{source}</span>
          {other && (
            <button
              type="button"
              className="au-chip btn"
              title={`Switch to ${other.title || stripExe(other.app_name)}`}
              onClick={() => handlers.onSelectSession(other.id)}
            >
              <Ic n="repeat" />
              {Math.max(0, current) + 1} / {sessions.length}
            </button>
          )}
          <span className="au-chip">{lyricChip}</span>
        </div>
      </div>

      <div className="au-m-meta">
        <KineticTitle key={title} text={title} />
        <div className="au-m-artist au-rise" style={rise(3)} title={media.artist || undefined}>
          <b>{hasTrack ? media.artist || 'Unknown artist' : ' '}</b>
        </div>
      </div>

      <Scrubber position={position} duration={duration} onSeek={handlers.onSeek} />

      <div className="au-m-ctl au-rise" style={rise(5)}>
        <button
          type="button"
          className={`au-pill ghost${shuffle ? ' on' : ''}`}
          aria-label="Shuffle"
          aria-pressed={shuffle}
          onClick={() => void onShuffle()}
        >
          <Ic n="shuffle" />
        </button>
        <button
          type="button"
          className="au-pill ico"
          aria-label="Previous"
          onClick={() => (position.get() > 4 ? handlers.onSeek(0) : handlers.onPrev())}
        >
          <Ic n="prev" fill />
        </button>
        <button
          type="button"
          className="au-pill accent play"
          onClick={() => handlers.onPlayPause()}
        >
          <Ic n={playing ? 'pause' : 'play'} fill />
          <span>{playing ? 'Pause' : 'Play'}</span>
        </button>
        <button
          type="button"
          className="au-pill ico"
          aria-label="Next"
          onClick={() => handlers.onNext()}
        >
          <Ic n="next" fill />
        </button>
        <button
          type="button"
          className={`au-pill ghost${repeat > 0 ? ' on' : ''}`}
          aria-label="Repeat"
          aria-pressed={repeat > 0}
          onClick={() => void onRepeat()}
        >
          <Ic n="repeat" />
        </button>
      </div>

      <div className={`au-m-b au-rise${panel === 'mixer' ? ' mx' : ''}`} style={rise(2)}>
        <div className="au-m-tabs" role="tablist" aria-label="Lyrics or mixer">
          <button
            type="button"
            role="tab"
            aria-selected={panel === 'lyrics'}
            className={panel === 'lyrics' ? 'on' : undefined}
            onClick={() => onPanel('lyrics')}
          >
            Lyrics
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panel === 'mixer'}
            className={panel === 'mixer' ? 'on' : undefined}
            onClick={() => onPanel('mixer')}
          >
            Mixer
          </button>
        </div>
        <Lyrics
          lyrics={lyrics}
          trackKey={trackKey}
          position={position}
          offsetMs={settings.lyricOffsetMs ?? 0}
          onSeek={handlers.onSeek}
        />
        <Mixer
          active={panel === 'mixer'}
          volume={volume}
          micVolume={micVolume}
          micMuted={micMuted}
          brightness={brightness}
          handlers={handlers}
          toast={toast}
        />
      </div>
    </>
  );
};
