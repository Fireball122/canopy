import { useEffect, useRef } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { useIsland } from './context';
import { Icon } from './icons';
import { clamp, formatClock } from './model';

const BAR_BANDS = [1, 4, 9, 16, 24];

/** Collapsed state: progress ring art, 5-bar visualiser, title, clock and CPU dot. */
export const Pill = () => {
  const { settings } = useSettings();
  const { data, track, mode, audio, getTime, registerFrame } = useIsland();
  const artRef = useRef<HTMLDivElement>(null);
  const barsRef = useRef<HTMLDivElement>(null);
  const collapsed = mode !== 'full';
  const duration = track.duration;

  useEffect(() => {
    if (!collapsed) return;
    let n = 0;
    return registerFrame(() => {
      const bars = barsRef.current?.children;
      if (bars) {
        const fft = audio.current.fft;
        for (let i = 0; i < bars.length; i++) {
          (bars[i] as HTMLElement).style.transform =
            `scaleY(${(0.2 + fft[BAR_BANDS[i]] * 3.4).toFixed(2)})`;
        }
      }
      n += 1;
      if (n % 4 === 0 && artRef.current) {
        const p = duration > 0 ? clamp(getTime() / duration, 0, 1) : 0;
        artRef.current.style.setProperty('--p', `${(p * 100).toFixed(1)}%`);
      }
    });
  }, [collapsed, registerFrame, audio, getTime, duration]);

  const hot = data.stats.cpu_usage > 65;

  return (
    <div className="pill-ui">
      <div className="p-art" ref={artRef}>
        <i />
      </div>
      <div className="p-viz" ref={barsRef}>
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="p-title">{track.title}</div>
      <span className="p-flag" role="img" aria-label="Do not disturb on">
        <Icon name="moon" size={12} className="fill" />
      </span>
      <div className="p-time">{formatClock(data.currentTime, settings.clockFormat)}</div>
      <div className={`p-dot${hot ? ' hi' : ''}`} title="CPU" />
    </div>
  );
};
