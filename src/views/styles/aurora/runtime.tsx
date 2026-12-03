import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import type { AuroraEngine, FrameCallback } from './engine';

/* ── engine access ─────────────────────────────────────────────── */

export const EngineContext = createContext<AuroraEngine | null>(null);

export function useEngine(): AuroraEngine {
  const engine = useContext(EngineContext);
  if (!engine) {
    throw new Error('useEngine must be used inside the Aurora shell');
  }
  return engine;
}

/** Runs `cb` on every animation frame while `enabled`; always calls the latest closure. */
export function useFrame(cb: FrameCallback, enabled = true): void {
  const engine = useEngine();
  const latest = useRef(cb);
  useLayoutEffect(() => {
    latest.current = cb;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    return engine.onFrame((e, now) => latest.current(e, now));
  }, [engine, enabled]);
}

/** Cursor parallax for an element (`multiplier` px at the panel edge). */
export function useParallax(ref: RefObject<HTMLElement | null>, multiplier: number): void {
  const engine = useEngine();
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return engine.addParallax(el, multiplier);
  }, [engine, ref, multiplier]);
}

/* ── hi-dpi canvases ───────────────────────────────────────────── */

export interface CanvasView {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}

function sizeCanvas(c: HTMLCanvasElement): CanvasView | null {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (w === 0 || h === 0) return null;
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext('2d');
  if (!ctx) {
    console.warn('[aurora] 2D canvas unavailable');
    return null;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

/** Keeps a canvas' backing store matched to its CSS size; read `.current` inside frame callbacks. */
export function useCanvasView(
  ref: RefObject<HTMLCanvasElement | null>,
): RefObject<CanvasView | null> {
  const view = useRef<CanvasView | null>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return undefined;
    view.current = sizeCanvas(c);
    const ro = new ResizeObserver(() => {
      view.current = sizeCanvas(c);
    });
    ro.observe(c);
    return () => {
      ro.disconnect();
      view.current = null;
    };
  }, [ref]);
  return view;
}

/* ── tiny external store (playhead position) ───────────────────── */

export interface ValueStore<T> {
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createValueStore<T>(initial: T): ValueStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const l of listeners) l();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function useValueStore<T>(store: ValueStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
