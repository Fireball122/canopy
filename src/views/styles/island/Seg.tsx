import type { CssVars } from './model';

interface SegOption<T extends string> {
  value: T;
  label: string;
}

interface SegProps<T extends string> {
  label: string;
  options: ReadonlyArray<SegOption<T>>;
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
}

/** Pill segmented control whose highlight springs between options. */
export function Seg<T extends string>({ label, options, value, onChange, className }: SegProps<T>) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const style: CssVars = { '--n': options.length, '--i': index };
  return (
    <div
      className={className ? `seg ${className}` : 'seg'}
      style={style}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className={option.value === value ? 'on' : undefined}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
