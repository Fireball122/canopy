import type React from 'react';
import { type CSSProperties, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ValueStore } from '../runtime';
import type { LyricsState } from '../useLyrics';

const SCALE = 0.62;
const GAP = 17;
const CENTER_Y = 262;
/** Lines further than this from the active one are fully faded, so they are not rendered. */
const WINDOW_BEFORE = 6;
const WINDOW_AFTER = 7;

interface LyricsProps {
  lyrics: LyricsState;
  /** Identity of the current track; lines remount when it changes. */
  trackKey: string;
  position: ValueStore<number>;
  offsetMs: number;
  onSeek: (seconds: number) => void;
}

/** Measures the natural (unscaled) height of every line at the lyric column's width. */
function measureHeights(host: HTMLElement, texts: readonly string[]): number[] {
  const probe = document.createElement('div');
  probe.className = 'au-ly';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  const nodes = texts.map((text) => {
    const t = document.createElement('div');
    t.className = 't';
    t.textContent = text;
    probe.appendChild(t);
    return t;
  });
  host.appendChild(probe);
  const heights = nodes.map((n) => n.offsetHeight);
  host.removeChild(probe);
  return heights;
}

export const Lyrics: React.FC<LyricsProps> = ({ lyrics, trackKey, position, offsetMs, onSeek }) => {
  const { lines, status, synced } = lyrics;
  const hostRef = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState<number[]>([]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || lines.length === 0) {
      setHeights([]);
      return;
    }
    setHeights(
      measureHeights(
        host,
        lines.map((l) => l.text),
      ),
    );
  }, [lines]);

  // Re-render only when the active line changes, not on every playhead tick.
  const active = useSyncExternalStore(position.subscribe, () => {
    const t = position.get() - offsetMs / 1000;
    let a = 0;
    for (let i = 0; i < lines.length; i++) {
      if (t >= lines[i].time) a = i;
      else break;
    }
    return a;
  });

  const ready = lines.length > 0 && heights.length === lines.length;
  const first = Math.max(0, active - WINDOW_BEFORE);
  const last = Math.min(lines.length - 1, active + WINDOW_AFTER);
  const tops: number[] = [];
  if (ready) {
    const h = (i: number) => (i === active ? heights[i] : heights[i] * SCALE);
    tops[active] = CENTER_Y - h(active) / 2;
    for (let i = active - 1; i >= first; i--) tops[i] = tops[i + 1] - GAP - h(i);
    for (let i = active + 1; i <= last; i++) tops[i] = tops[i - 1] + h(i - 1) + GAP;
  }

  const rows: React.ReactNode[] = [];
  if (ready) {
    for (let i = first; i <= last; i++) {
      const d = Math.abs(i - active);
      rows.push(
        <button
          type="button"
          key={`${trackKey}:${i}`}
          className={`au-ly${i === active ? ' act' : ''}${i < active ? ' past' : ''}`}
          style={
            { transform: `translate3d(0,${tops[i].toFixed(1)}px,0)`, '--d': d } as CSSProperties
          }
          tabIndex={-1}
          disabled={!synced}
          onClick={() => onSeek(lines[i].time + offsetMs / 1000 + 0.01)}
        >
          <span className="t">{lines[i].text}</span>
        </button>,
      );
    }
  }

  return (
    <div className="au-lyr" ref={hostRef} aria-live="off">
      {rows}
      {lines.length === 0 && status === 'loading' && (
        <div className="au-lyr-empty">Finding lyrics…</div>
      )}
      {lines.length === 0 && status === 'none' && (
        <div className="au-lyr-empty">No lyrics found</div>
      )}
    </div>
  );
};
