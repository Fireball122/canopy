import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './icons';

export interface ToastOptions {
  label?: string;
  fn?: () => void;
  icon?: IconName;
  ms?: number;
}

export type ToastFn = (message: string, options?: ToastOptions) => void;

interface ToastEntry {
  id: number;
  message: string;
  icon: IconName;
  label?: string;
  fn?: () => void;
  ms: number;
  leaving: boolean;
}

const ToastContext = createContext<ToastFn | null>(null);

export function useToast(): ToastFn {
  const fn = useContext(ToastContext);
  if (!fn) {
    throw new Error('useToast must be used inside <ToastProvider>');
  }
  return fn;
}

const MAX_VISIBLE = 3;
const LEAVE_MS = 300;

export function ToastProvider({
  host,
  children,
}: {
  /** Element the toast stack renders into (the panel), so it positions inside it. */
  host: HTMLElement | null;
  children: ReactNode;
}) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const timers = useRef(new Map<number, number>());
  const nextId = useRef(1);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const handle of pending.values()) window.clearTimeout(handle);
      pending.clear();
    };
  }, []);

  // Entries that fall off the MAX_VISIBLE window never reach their own leave timer; drop them here.
  useEffect(() => {
    const visible = new Set(toasts.map((t) => t.id));
    for (const [id, handle] of timers.current) {
      if (visible.has(id)) continue;
      window.clearTimeout(handle);
      timers.current.delete(id);
    }
  }, [toasts]);

  const schedule = useCallback((id: number, ms: number, action: () => void) => {
    const previous = timers.current.get(id);
    if (previous !== undefined) window.clearTimeout(previous);
    timers.current.set(id, window.setTimeout(action, ms));
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      setToasts((list) =>
        list.some((t) => t.id === id && !t.leaving)
          ? list.map((t) => (t.id === id ? { ...t, leaving: true } : t))
          : list,
      );
      schedule(id, LEAVE_MS, () => {
        timers.current.delete(id);
        setToasts((list) => list.filter((t) => t.id !== id));
      });
    },
    [schedule],
  );

  const toast = useCallback<ToastFn>(
    (message, options = {}) => {
      const id = nextId.current++;
      const ms = options.ms ?? 3600;
      setToasts((list) => {
        const trimmed = list.slice(Math.max(0, list.length - (MAX_VISIBLE - 1)));
        return [
          ...trimmed,
          {
            id,
            message,
            icon: options.icon ?? 'check',
            label: options.label,
            fn: options.fn,
            ms,
            leaving: false,
          },
        ];
      });
      schedule(id, ms, () => dismiss(id));
    },
    [dismiss, schedule],
  );

  const stack = useMemo(
    () => (
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={t.leaving ? 'toast out' : 'toast'}>
            <Icon name={t.icon} />
            <span>{t.message}</span>
            {t.label ? (
              <button
                type="button"
                onClick={() => {
                  t.fn?.();
                  dismiss(t.id);
                }}
              >
                {t.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    ),
    [toasts, dismiss],
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {host ? createPortal(stack, host) : null}
    </ToastContext.Provider>
  );
}
