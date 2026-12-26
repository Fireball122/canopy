import type React from 'react';
import { type CSSProperties, memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DrawFn, HourlyPoint } from './charts';
import { useLive } from './context';
import type { History } from './telemetry';
import { clamp } from './util';

export function cssVars(vars: Record<string, string | number>): CSSProperties {
  return vars as CSSProperties;
}

/* ── pixel capybara ── */
const CAPI_PALETTE: Record<string, string> = {
  k: '#3b2418',
  r: '#e2603a',
  o: '#f4a951',
  d: '#e9b26f',
  c: '#f8dfb1',
  e: '#3b2418',
  p: '#f08a7a',
  m: '#3b2418',
};
const capiBody = (i: string): string => `...k${i}k...`;
const CAPI_ROWS = [
  '.....kkkkkk.....',
  '...kkrrrrrrkk...',
  '..krroorrrrrrk..',
  '.krrrrrroorrrrk.',
  '.krooorrrrrrorrk',
  'krrrooorrrrrrork',
  'kkkkkkkkkkkkkkkk',
  '.kddddddddddddk.',
  capiBody('cccccccc'),
  capiBody('cccccccc'),
  capiBody('cceccecc'),
  capiBody('cpcmmcpc'),
  capiBody('cccccccc'),
  '...kkkkkkkkkk...',
];

const CAPI_RECTS: { key: string; x: number; y: number; fill: string }[] = [];
CAPI_ROWS.forEach((row, y) => {
  [...row].forEach((ch, x) => {
    const fill = CAPI_PALETTE[ch];
    if (fill) CAPI_RECTS.push({ key: `${x}-${y}`, x, y, fill });
  });
});

export const Capi = memo(function Capi() {
  return (
    <svg viewBox="0 0 16 14" shapeRendering="crispEdges" role="img" aria-label="capi the capybara">
      {CAPI_RECTS.map((r) => (
        <rect key={r.key} x={r.x} y={r.y} width={1} height={1} fill={r.fill} />
      ))}
    </svg>
  );
});

/* ── toggle row "[x] label" ── */
interface TglProps {
  on: boolean;
  label: string;
  hint?: string;
  onToggle: () => void;
  radio?: boolean;
  seg?: { key: string; val: string };
}

export const Tgl: React.FC<TglProps> = ({ on, label, hint, onToggle, radio, seg }) => (
  <button
    type="button"
    {...{ role: radio ? 'radio' : 'switch', 'aria-checked': on }}
    className={`tgl it${on ? ' on' : ''}${radio ? ' radio' : ''}`}
    onClick={onToggle}
    data-seg={seg?.key}
    data-val={seg?.val}
    tabIndex={-1}
  >
    <span className="bx" />
    <span>{label}</span>
    {hint ? <span className="d">{hint}</span> : null}
  </button>
);

/* ── segmented control ── */
export interface SegOption<T extends string | number> {
  value: T;
  label?: string;
}

interface SegsProps<T extends string | number> {
  name: string;
  value: T;
  options: SegOption<T>[];
  onChange: (v: T) => void;
}

export function Segs<T extends string | number>({
  name,
  value,
  options,
  onChange,
}: SegsProps<T>): React.ReactElement {
  return (
    <span className="segs" role="group" aria-label={name}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          tabIndex={-1}
          data-seg={name}
          aria-pressed={o.value === value}
          className={`seg-btn${o.value === value ? ' on' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label ?? String(o.value)}
        </button>
      ))}
    </span>
  );
}

/* ── segmented meter ── */
export const Meter: React.FC<{
  pct: number;
  lv?: 0 | 1 | 2;
  color?: string;
  thin?: boolean;
  className?: string;
}> = ({ pct, lv, color, thin, className }) => (
  <div
    className={`meter${thin ? ' thin' : ''}${className ? ` ${className}` : ''}`}
    data-lv={lv}
    style={cssVars(
      color
        ? { '--p': `${clamp(pct, 0, 100)}%`, '--c': color }
        : { '--p': `${clamp(pct, 0, 100)}%` },
    )}
  />
);

export const levelOf = (p: number): 0 | 1 | 2 => (p > 85 ? 2 : p > 65 ? 1 : 0);

/* ── pixel slider (native range underneath for pointer + a11y) ── */
interface SliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  label: string;
  onChange: (v: number) => void;
  disabled?: boolean;
}

export const Slider: React.FC<SliderProps> = ({
  value,
  min,
  max,
  step,
  label,
  onChange,
  disabled,
}) => (
  <div
    className={`sl${disabled ? ' dis' : ''}`}
    style={cssVars({ '--p': `${((clamp(value, min, max) - min) / (max - min)) * 100}%` })}
  >
    <i />
    <input
      type="range"
      tabIndex={-1}
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.currentTarget.value))}
      onPointerUp={(e) => e.currentTarget.blur()}
    />
  </div>
);

/* ── seek bar: commits on release so we don't spam the host while dragging ── */
export const Seek: React.FC<{
  position: number;
  duration: number;
  onSeek: (secs: number) => void;
}> = ({ position, duration, onSeek }) => {
  const [drag, setDrag] = useState<number | null>(null);
  const dur = Math.max(1, duration);
  const shown = drag ?? position;
  const commit = () => {
    if (drag !== null) {
      onSeek(drag);
      setDrag(null);
    }
  };
  return (
    <div
      className="seek"
      style={cssVars({ '--p': `${duration > 0 ? clamp((shown / dur) * 100, 0, 100) : 0}%` })}
    >
      <i />
      <input
        type="range"
        tabIndex={-1}
        aria-label="Seek"
        min={0}
        max={dur}
        step={1}
        disabled={duration === 0}
        value={clamp(shown, 0, dur)}
        onChange={(e) => setDrag(Number(e.currentTarget.value))}
        onPointerUp={(e) => {
          commit();
          e.currentTarget.blur();
        }}
        onKeyUp={commit}
        onBlur={commit}
      />
    </div>
  );
};

/* ── canvas that redraws every frame from shared live refs ── */
interface LiveCanvasProps {
  draw: DrawFn;
  label: string;
  series?: (h: History) => number[][];
  hourly?: HourlyPoint[];
}

export const LiveCanvas: React.FC<LiveCanvasProps> = ({ draw, label, series, hourly }) => {
  const live = useLive();
  const ref = useRef<HTMLCanvasElement | null>(null);
  const latest = useRef({ draw, series, hourly });
  useLayoutEffect(() => {
    latest.current = { draw, series, hourly };
  });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      console.warn('[tiling] 2d canvas context unavailable');
      return;
    }
    let w = 0;
    let h = 0;
    let raf = 0;
    const fontMono = getComputedStyle(canvas).getPropertyValue('--font-mono').trim() || 'monospace';
    const ro = new ResizeObserver(() => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
    });
    ro.observe(canvas);
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || !live.panelOpen.current || !w || !h) return;
      if (canvas.offsetParent === null) return;
      live.spectrum.step(ts, live.getBands(), live.sensitivity.current);
      const k = window.devicePixelRatio || 1;
      const W = Math.round(w * k);
      const H = Math.round(h * k);
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cur = latest.current;
      cur.draw(ctx, w, h, {
        colors: live.colors.current,
        spectrum: live.spectrum,
        series: cur.series ? cur.series(live.hist) : [],
        hourly: cur.hourly ?? [],
        fontMono,
      });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [live]);

  return <canvas ref={ref} role="img" aria-label={label} />;
};
