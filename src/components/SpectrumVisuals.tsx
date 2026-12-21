import type React from 'react';
import { useEffect, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { useSpectrum } from '../services/spectrum';
import { RadialGauge } from './RadialGauge';

const AUDIBLE = 0.02;

/** Spoke ring around the album art. */
export const SpectrumRing: React.FC<{ size: number; playing: boolean }> = ({ size, playing }) => {
  const { settings } = useSettings();
  const bands = useSpectrum();
  const sensitivity = settings.visualizerSensitivity || 1;
  return (
    <RadialGauge
      bands={bands.map((b) => b * sensitivity)}
      active={playing || bands.some((b) => b > AUDIBLE)}
      size={size}
      accentColor="var(--theme-accent)"
      secondaryColor="var(--theme-accent-warm, var(--theme-accent))"
    />
  );
};

export interface SpectrumBarsProps {
  count: number;
  /** Bands to advance per bar: 2 spreads fewer bars over the whole spectrum. */
  stride?: number;
  className?: string;
}

/** Bar equaliser. Bars are scaled, not resized, so a frame costs no layout. */
export const SpectrumBars: React.FC<SpectrumBarsProps> = ({
  count,
  stride = 1,
  className = '',
}) => {
  const { settings } = useSettings();
  const bands = useSpectrum();
  const sensitivity = settings.visualizerSensitivity || 1;
  return (
    <div className={`flex items-end overflow-hidden ${className}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const raw = bands[i * stride] || 0;
        const amp = raw > 0.005 ? Math.min(1, raw * 2.5 * sensitivity) : 0;
        return (
          <div
            key={i}
            className="flex-1 h-full rounded-t-sm origin-bottom"
            style={{
              transform: `scaleY(${Math.max(0.1, amp).toFixed(3)})`,
              background: 'linear-gradient(180deg, var(--theme-accent), var(--theme-border))',
              opacity: amp > 0.04 ? 0.95 : 0.28,
            }}
          />
        );
      })}
    </div>
  );
};

const WAVE_POINTS = 22;
const WAVE_TICK_MS = 45;

/** Oscilloscope line. The phase ticker lives here so it never re-renders the media view. */
export const SpectrumWave: React.FC<{ playing: boolean; running: boolean }> = ({
  playing,
  running,
}) => {
  const bands = useSpectrum();
  const [tick, setTick] = useState<number>(0);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setTick((prev) => (prev + 1) % 360), WAVE_TICK_MS);
    return () => window.clearInterval(timer);
  }, [running]);

  const points = Array.from({ length: WAVE_POINTS }, (_, i) => {
    const x = (i / (WAVE_POINTS - 1)) * 330;
    const raw = bands[i] || 0;
    const amp = raw > 0.03 ? raw * 2.0 : playing ? 0.45 : 0.05;
    const y = 18 + Math.sin(tick * 0.5 + i * 0.6) * (amp * 14 + (playing ? 3 : 1));
    return `L ${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return (
    <svg
      className="w-full h-full"
      viewBox="0 0 330 36"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={`M 0 18 ${points.join(' ')}`}
        fill="none"
        stroke="var(--theme-accent)"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </svg>
  );
};
