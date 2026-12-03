import type React from 'react';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { InstalledAppItem } from '../../../../services/hostBridge';
import { useData, useLive } from '../context';
import { initials } from '../util';
import { tempText } from '../wx';

/** Formats a temperature from the weather feed in the user's preferred unit. */
export function useTemp(): (value: number, short?: boolean) => string {
  const { weather, tempUnit } = useData();
  return (value, short = false) =>
    weather.isLive ? tempText(value, weather.unit, tempUnit, short) : '—';
}

/** App icon if the host provided one, otherwise a two-letter glyph. */
export const AppGlyph: React.FC<{ app: InstalledAppItem }> = ({ app }) =>
  app.icon_data_url ? <img src={app.icon_data_url} alt="" /> : <span>{initials(app.name)}</span>;

/** True while the element is actually rendered (its workspace is the active one). */
export function useVisible<T extends HTMLElement>(): [RefObject<T>, boolean] {
  const ref = useRef<T | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) setVisible(last.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible];
}

/** Calls `fn` immediately and then every `ms` while `enabled` and the panel is open. */
export function usePoll(enabled: boolean, ms: number, fn: () => void | Promise<void>): void {
  const live = useLive();
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      if (document.hidden || !live.panelOpen.current) return;
      void Promise.resolve(latest.current()).catch((err: unknown) => {
        console.warn('[tiling] poll failed', err);
      });
    };
    run();
    const id = window.setInterval(run, ms);
    return () => window.clearInterval(id);
  }, [enabled, ms, live]);
}
