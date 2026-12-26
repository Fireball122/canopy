import {
  createContext,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Icon, type IconName } from './icons';
import { useLiveStore } from './live';
import { clamp } from './storage';
import { HISTORY, type HistKey, useTelemetry } from './telemetry';
import { useBentoTheme } from './theme';
import { useTick } from './ticker';
import type { CssVars } from './types';
import { drawBars, drawRing, type VizColors } from './viz';

/** False while a tab is hidden so its canvases stop drawing. */
export const ViewActiveContext = createContext(true);

export function useViewActive(): boolean {
  return useContext(ViewActiveContext);
}

/* ---------------------------------------------------------------- headings & chips */

interface HdProps {
  icon: IconName;
  label: ReactNode;
  sp?: ReactNode;
  spClass?: string;
  className?: string;
}

/** Widget heading: glyph, mono caption and an optional right-aligned cluster. */
export function Hd({ icon, label, sp, spClass, className }: HdProps) {
  return (
    <div className={className ? `wt ${className}` : 'wt'}>
      <Icon name={icon} />
      <span>{label}</span>
      {sp ? <span className={spClass ? `sp ${spClass}` : 'sp'}>{sp}</span> : null}
    </div>
  );
}

export function Chip({
  children,
  ac,
  className,
}: {
  children: ReactNode;
  ac?: boolean;
  className?: string;
}) {
  const cls = ['chip', ac ? 'ac' : '', className ?? ''].filter(Boolean).join(' ');
  return <b className={cls}>{children}</b>;
}

export function Ring({ value }: { value: number }) {
  const style: CssVars = { '--p': clamp(value, 0, 100).toFixed(1) };
  return (
    <svg className="rg" viewBox="0 0 48 48" aria-hidden="true">
      <circle className="bg" cx="24" cy="24" r="20" />
      <circle className="fg" cx="24" cy="24" r="20" pathLength="100" style={style} />
    </svg>
  );
}

export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={on ? 'sw on' : 'sw'}
      onClick={() => onChange(!on)}
    />
  );
}

/* ---------------------------------------------------------------- slider */

interface SliderProps {
  /** 0..1 */
  value: number;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  orientation?: 'h' | 'v';
  className?: string;
  label: string;
  /** Suppress the fill/thumb easing (used for the playhead). */
  instant?: boolean;
  hue?: number;
}

export function Slider({
  value,
  onChange,
  onCommit,
  orientation = 'h',
  className,
  label,
  instant,
  hue,
}: SliderProps) {
  const [local, setLocal] = useState<number | null>(null);
  const shown = clamp(local ?? value, 0, 1);

  const read = (event: PointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    return orientation === 'v'
      ? clamp(1 - (event.clientY - rect.top) / rect.height, 0, 1)
      : clamp((event.clientX - rect.left) / rect.width, 0, 1);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = read(event);
    setLocal(next);
    onChange(next);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (local === null) return;
    const next = read(event);
    setLocal(next);
    onChange(next);
  };

  const finish = () => {
    if (local === null) return;
    onCommit?.(local);
    setLocal(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.03;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = shown + step;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = shown - step;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 1;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    const clamped = clamp(next, 0, 1);
    onChange(clamped);
    onCommit?.(clamped);
  };

  const cls = [
    'sl',
    orientation,
    className ?? '',
    local !== null ? 'drag' : '',
    instant ? 'nt' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const style: CssVars = { '--v': shown.toFixed(4) };
  if (hue !== undefined) style['--h'] = hue;

  return (
    <div
      className={cls}
      style={style}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation === 'v' ? 'vertical' : 'horizontal'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyDown={onKeyDown}
    />
  );
}

/* ---------------------------------------------------------------- segmented control */

export interface SegOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  title?: string;
}

interface SegProps<T extends string> {
  options: readonly SegOption<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'nav' | 'sm' | 'default';
  label: string;
  className?: string;
}

export function Seg<T extends string>({
  options,
  value,
  onChange,
  variant = 'default',
  label,
  className,
}: SegProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const placedOnce = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `value` moves the thumb
  useLayoutEffect(() => {
    const seg = ref.current;
    if (!seg) return;
    const place = () => {
      const on = seg.querySelector<HTMLElement>('button.on');
      const thumb = seg.querySelector<HTMLElement>('.thumb');
      if (!on || !thumb) return;
      thumb.style.left = `${on.offsetLeft}px`;
      thumb.style.width = `${on.offsetWidth}px`;
    };
    let release = 0;
    let settle = 0;
    if (!placedOnce.current) {
      placedOnce.current = true;
      seg.classList.add('nt');
      place();
      release = window.setTimeout(() => seg.classList.remove('nt'), 120);
    } else {
      place();
    }
    // The nav's active label eases open/closed and the container can resize: every size change of
    // the pill or one of its buttons re-seats the thumb (without easing, so it tracks the layout
    // exactly and never lags behind a stale measurement).
    const observer = new ResizeObserver(() => {
      if (variant === 'nav') {
        place();
        return;
      }
      if (seg.classList.contains('nt')) return;
      seg.classList.add('nt');
      place();
      settle = requestAnimationFrame(() => seg.classList.remove('nt'));
    });
    observer.observe(seg);
    if (variant === 'nav')
      for (const button of seg.querySelectorAll('button')) observer.observe(button);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(settle);
      window.clearTimeout(release);
    };
  }, [value, variant]);

  const cls = ['seg', variant === 'nav' ? 'nav' : '', variant === 'sm' ? 'sm' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={ref} className={cls} role="group" aria-label={label}>
      <div className="thumb" />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'on' : ''}
          aria-pressed={option.value === value}
          aria-label={variant === 'nav' ? option.label : undefined}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.icon ? <Icon name={option.icon} /> : null}
          {variant === 'nav' ? <span>{option.label}</span> : option.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- canvases */

interface SparkProps {
  kind: HistKey | 'net';
  hue: number;
  max?: number;
  className?: string;
}

export function Spark({ kind, hue, max, className }: SparkProps) {
  const telemetry = useTelemetry();
  const theme = useBentoTheme();
  const active = useViewActive();
  const ref = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState(0);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => setBox((n) => n + 1));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !active) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const hsl = (alpha?: number) =>
      `hsl(${hue + theme.hshift} 62% ${theme.light ? 40 : 66}%${alpha === undefined ? '' : ` / ${alpha}`})`;
    const series: Array<[HistKey, string, boolean]> =
      kind === 'net'
        ? [
            ['down', hsl(), true],
            ['up', theme.warmCss, false],
          ]
        : [[kind, hsl(), true]];
    const scale =
      max ??
      (kind === 'net' ? Math.max(50, ...telemetry.hist.down, ...telemetry.hist.up) * 1.15 : 100);
    // Samples are right-aligned: the line grows in from the right until the window is full, so
    // an empty or short history never shows placeholder data.
    const step = w / (HISTORY - 1);
    for (const [key, stroke, fill] of series) {
      const data = telemetry.hist[key];
      const n = data.length;
      if (n === 0) continue;
      const x0 = w - (n - 1) * step;
      const pad = 2;
      ctx.beginPath();
      data.forEach((v, i) => {
        const px = x0 + i * step;
        const py = h - pad - (clamp(v, 0, scale) / scale) * (h - pad * 2);
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      });
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.stroke();
      if (fill && n > 1) {
        ctx.lineTo(w, h);
        ctx.lineTo(x0, h);
        ctx.closePath();
        const gradient = ctx.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, hsl(0.35));
        gradient.addColorStop(1, hsl(0));
        ctx.fillStyle = gradient;
        ctx.fill();
      }
    }
    const lead = telemetry.hist[series[0][0]];
    if (lead.length === 0) return;
    const ly = h - 2 - (clamp(lead[lead.length - 1], 0, scale) / scale) * (h - 4);
    ctx.fillStyle = hsl();
    ctx.beginPath();
    ctx.arc(w - 2, ly, 2.4, 0, Math.PI * 2);
    ctx.fill();
  });

  return <canvas ref={ref} className={className ? `spark ${className}` : 'spark'} data-box={box} />;
}

interface VizProps {
  kind: 'bars' | 'ring';
  count?: number;
  gap?: number;
  className?: string;
}

/** Audio visualizer drawn from the shared smoothed spectrum on the shell ticker. */
export function Viz({ kind, count = 40, gap = 3, className }: VizProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useBentoTheme();
  const store = useLiveStore();
  const active = useViewActive();
  const colors = useRef<VizColors>({
    accent: theme.accentCss,
    warm: theme.warmCss,
    hue: 112,
    light: theme.light,
  });
  colors.current = {
    accent: theme.accentCss,
    warm: theme.warmCss,
    hue: theme.accent.h,
    light: theme.light,
  };

  useTick(() => {
    const canvas = ref.current;
    if (!canvas || !active) return;
    if (kind === 'bars') {
      drawBars(canvas, count, gap, colors.current);
      return;
    }
    const { effectivePosition, effectiveDuration } = store.get();
    drawRing(
      canvas,
      effectiveDuration > 0 ? effectivePosition / effectiveDuration : 0,
      colors.current,
    );
  });

  return <canvas ref={ref} className={className} aria-hidden="true" tabIndex={-1} />;
}
