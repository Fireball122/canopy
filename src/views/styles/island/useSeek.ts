import { useCallback, useEffect, useRef } from 'react';
import { useIsland } from './context';
import { clamp, fmtTime } from './model';

/**
 * Drives a seek slider + elapsed-time label from the shared playback clock.
 * Returns refs for the two elements and the handlers to spread on `<Slider>`.
 */
export function useSeek(enabled: boolean) {
  const { track, mode, getTime, scrubTo, seekTo, registerFrame } = useIsland();
  const curRef = useRef<HTMLSpanElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const duration = track.duration;

  const paint = useCallback(() => {
    const t = getTime();
    sliderRef.current?.style.setProperty(
      '--v',
      (duration > 0 ? clamp(t / duration, 0, 1) : 0).toFixed(4),
    );
    const label = fmtTime(t);
    if (curRef.current && curRef.current.textContent !== label) curRef.current.textContent = label;
  }, [getTime, duration]);

  const visible = enabled && mode === 'full';
  useEffect(() => {
    if (!visible) return;
    paint();
    let n = 0;
    return registerFrame(() => {
      n += 1;
      if (n % 3 === 0) paint();
    });
  }, [visible, paint, registerFrame]);

  return {
    curRef,
    sliderRef,
    onChange: (v: number) => {
      if (duration === 0) return;
      scrubTo(v * duration);
      paint();
    },
    onCommit: (v: number) => {
      if (duration > 0) seekTo(v * duration);
    },
    onDragEnd: () => scrubTo(null),
    onNudge: (dir: -1 | 1) => {
      if (duration > 0) seekTo(clamp(getTime() + dir * 5, 0, duration));
    },
  };
}
