import type { KeyboardEvent, PointerEvent, Ref } from 'react';
import { type CssVars, clamp } from './model';

interface SliderProps {
  label: string;
  /** controlled value 0..1; omit when the parent drives `--v` imperatively (e.g. the seek bar) */
  value?: number;
  onChange?: (value: number) => void;
  /** fired once when a drag / key press settles */
  onCommit?: (value: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  /** arrow-key step for sliders without a controlled value */
  onNudge?: (direction: -1 | 1) => void;
  variant?: 'thin' | 'vertical';
  sliderRef?: Ref<HTMLDivElement>;
  keyStep?: number;
}

function keyDirection(key: string): -1 | 0 | 1 {
  if (key === 'ArrowLeft' || key === 'ArrowDown') return -1;
  if (key === 'ArrowRight' || key === 'ArrowUp') return 1;
  return 0;
}

/** Pointer + keyboard slider drawn with the island track/thumb primitives. */
export const Slider = ({
  label,
  value,
  onChange,
  onCommit,
  onDragStart,
  onDragEnd,
  onNudge,
  variant,
  sliderRef,
  keyStep = 0.04,
}: SliderProps) => {
  const vertical = variant === 'vertical';
  const thumb = variant === 'thin' ? 12 : 14;

  const read = (e: PointerEvent<HTMLDivElement>): number => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    // the stage is scaled to fit the window; the thumb inset scales with it
    const s = vertical ? r.height / (el.offsetHeight || 1) : r.width / (el.offsetWidth || 1);
    const k = thumb * s;
    const v = vertical
      ? 1 - (e.clientY - r.top - k / 2) / (r.height - k)
      : (e.clientX - r.left - k / 2) / (r.width - k);
    return clamp(v, 0, 1);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    onDragStart?.();
    onChange?.(read(e));
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) onChange?.(read(e));
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const v = read(e);
    e.currentTarget.releasePointerCapture(e.pointerId);
    onChange?.(v);
    onCommit?.(v);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = keyDirection(e.key);
    if (dir === 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (value === undefined) {
      onNudge?.(dir);
      return;
    }
    const next = clamp(value + dir * keyStep, 0, 1);
    onChange?.(next);
    onCommit?.(next);
  };

  const style: CssVars | undefined = value === undefined ? undefined : { '--v': value.toFixed(4) };

  return (
    <div
      ref={sliderRef}
      className={`sl${variant === 'thin' ? ' thin' : ''}${vertical ? ' v' : ''}`}
      style={style}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === undefined ? undefined : Math.round(value * 100)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onLostPointerCapture={() => onDragEnd?.()}
      onKeyDown={onKeyDown}
    >
      <i className="f" />
      <i className="t" />
    </div>
  );
};
