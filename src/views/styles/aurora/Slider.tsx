import type React from 'react';
import { type CSSProperties, useRef, useState } from 'react';
import { clamp } from './color';

export interface SliderProps {
  /** Current value, 0..1. */
  value: number;
  label: string;
  className?: string;
  /** Keyboard step as a fraction of the range. */
  step?: number;
  valueText?: string;
  onInput?: (v: number) => void;
  onCommit?: (v: number) => void;
  onDragChange?: (dragging: boolean) => void;
}

/** Glass slider: pointer drag, click-to-seek and full keyboard support. */
export const Slider: React.FC<SliderProps> = ({
  value,
  label,
  className,
  step = 0.05,
  valueText,
  onInput,
  onCommit,
  onDragChange,
}) => {
  const [drag, setDrag] = useState<number | null>(null);
  const dragging = useRef(false);
  const shown = clamp(drag ?? value);

  const read = (e: React.PointerEvent<HTMLDivElement>): number => {
    const r = e.currentTarget.getBoundingClientRect();
    return r.width === 0 ? 0 : clamp((e.clientX - r.left) / r.width);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = read(e);
    setDrag(v);
    onDragChange?.(true);
    onInput?.(v);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const v = read(e);
    setDrag(v);
    onInput?.(v);
  };
  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    const v = read(e);
    setDrag(null);
    onDragChange?.(false);
    onCommit?.(v);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = shown - step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = shown + step;
    else if (e.key === 'PageDown') next = shown - step * 2;
    else if (e.key === 'PageUp') next = shown + step * 2;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 1;
    if (next === null) return;
    e.preventDefault();
    const v = clamp(next);
    onInput?.(v);
    onCommit?.(v);
  };

  return (
    <div
      className={`au-sl${drag !== null ? ' drag' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--p': shown } as CSSProperties}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-valuetext={valueText}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
    >
      <i className="au-sl-f" />
      <b className="au-sl-k" />
    </div>
  );
};

export interface SwitchProps {
  on: boolean;
  label: string;
  onChange: (next: boolean) => void;
}

export const Switch: React.FC<SwitchProps> = ({ on, label, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    className={`au-sw${on ? ' on' : ''}`}
    onClick={() => onChange(!on)}
  />
);

export interface SegOption<T extends string> {
  value: T;
  label: string;
}

export function Seg<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T;
  options: ReadonlyArray<SegOption<T>>;
  label: string;
  onChange: (next: T) => void;
}): React.ReactElement {
  return (
    <div className="au-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === value ? 'on' : undefined}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
