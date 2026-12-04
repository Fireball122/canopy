import {
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { MsgKind } from './context';
import { WORKSPACES } from './layout';
import { loadStored, saveStored } from './storage';
import { clamp } from './util';

type Dir = 'L' | 'R' | 'U' | 'D';
const DIRS: Record<string, Dir> = {
  h: 'L',
  ArrowLeft: 'L',
  j: 'D',
  ArrowDown: 'D',
  k: 'U',
  ArrowUp: 'U',
  l: 'R',
  ArrowRight: 'R',
};

type AreaMap = Record<string, Record<string, string>>;

const isAreaMap = (v: unknown): v is AreaMap =>
  typeof v === 'object' &&
  v !== null &&
  Object.entries(v).every(([key, m]) => {
    const ws = WORKSPACES.find((w) => w.key === key);
    if (!ws || typeof m !== 'object' || m === null) return false;
    const ids = new Set(ws.panes.map((p) => p.id));
    return Object.entries(m).every(([a, b]) => ids.has(a) && typeof b === 'string' && ids.has(b));
  });
const isWsIndex = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < WORKSPACES.length;

/** Directional neighbour search (same scoring as the concept: distance + perpendicular offset). */
function nearest(rects: DOMRect[], ci: number, dir: Dir): number {
  const c = rects[ci];
  let best = -1;
  let bs = 1e9;
  const cx = c.left + c.width / 2;
  const cy = c.top + c.height / 2;
  rects.forEach((r, i) => {
    if (i === ci) return;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    let prim = 0;
    let perp = 0;
    let ok = false;
    if (dir === 'R') {
      prim = r.left - c.right;
      perp = Math.abs(y - cy);
      ok = x > cx && (r.left >= c.right - 4 || r.left > cx);
    } else if (dir === 'L') {
      prim = c.left - r.right;
      perp = Math.abs(y - cy);
      ok = x < cx && (r.right <= c.left + 4 || r.right < cx);
    } else if (dir === 'D') {
      prim = r.top - c.bottom;
      perp = Math.abs(x - cx);
      ok = y > cy && (r.top >= c.bottom - 4 || r.top > cy);
    } else {
      prim = c.top - r.bottom;
      perp = Math.abs(x - cx);
      ok = y < cy && (r.bottom <= c.top + 4 || r.bottom < cy);
    }
    if (!ok) return;
    const ov =
      dir === 'L' || dir === 'R'
        ? Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top)
        : Math.min(c.right, r.right) - Math.max(c.left, r.left);
    const sc = Math.max(0, prim) + perp * (ov > 0 ? 0.6 : 2.5);
    if (sc < bs) {
      bs = sc;
      best = i;
    }
  });
  return best;
}

function setNativeValue(input: HTMLInputElement, value: number): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, String(value));
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

interface EngineOptions {
  contentRef: RefObject<HTMLDivElement | null>;
  ringRef: RefObject<HTMLDivElement | null>;
  msg: (text: string, kind?: MsgKind) => void;
  /** Bumps whenever gap/radius/titlebars change so the ring is re-measured. */
  layoutKey: string;
  animate: boolean;
  /** Number of enabled workspaces (the terminal one only counts while its setting is on). */
  wsCount: number;
}

export function useTilingEngine({
  contentRef,
  ringRef,
  msg,
  layoutKey,
  animate,
  wsCount,
}: EngineOptions) {
  const [ws, setWs] = useState<number>(() => loadStored('ws', 0, isWsIndex));
  const [focus, setFocus] = useState<Record<number, string>>(() =>
    Object.fromEntries(WORKSPACES.map((w, i) => [i, w.panes[0].id])),
  );
  const [areas, setAreas] = useState<AreaMap>(() => loadStored('areas', {}, isAreaMap));
  const [zoom, setZoom] = useState<string | null>(null);
  const [enter, setEnter] = useState<{ ws: number; dir: 'enter-r' | 'enter-l' } | null>(null);
  const [swapFlash, setSwapFlash] = useState(false);

  const live = useRef({ ws, focus, zoom, areas, animate, wsCount });
  useLayoutEffect(() => {
    live.current = { ws, focus, zoom, areas, animate, wsCount };
  });
  const curEl = useRef<HTMLElement | null>(null);
  const pendingFlip = useRef<Map<string, DOMRect> | null>(null);
  const timers = useRef<{ enter?: number; swap?: number; ring?: number }>({});

  useEffect(() => saveStored('ws', ws), [ws]);
  useEffect(() => {
    if (ws >= wsCount) setWs(Math.max(0, wsCount - 1));
  }, [ws, wsCount]);
  useEffect(() => saveStored('areas', areas), [areas]);

  /* ── DOM helpers ── */
  const wsEl = useCallback(
    () => contentRef.current?.querySelector<HTMLElement>('.ws.on') ?? null,
    [contentRef],
  );
  const visPanes = useCallback(
    () =>
      Array.from(wsEl()?.querySelectorAll<HTMLElement>('.pane') ?? []).filter(
        (p) => p.offsetParent !== null,
      ),
    [wsEl],
  );
  const focusedEl = useCallback(() => {
    const { ws: w, focus: f } = live.current;
    return wsEl()?.querySelector<HTMLElement>(`.pane[data-id="${f[w]}"]`) ?? null;
  }, [wsEl]);

  /* ── focus ring ── */
  const placeRing = useCallback(() => {
    const ring = ringRef.current;
    if (!ring) return;
    const p = focusedEl();
    const parent = p?.offsetParent;
    if (!p || !(parent instanceof HTMLElement)) {
      ring.style.opacity = '0';
      return;
    }
    ring.style.opacity = '1';
    ring.style.transform = `translate(${parent.offsetLeft + p.offsetLeft}px,${parent.offsetTop + p.offsetTop}px)`;
    ring.style.width = `${p.offsetWidth}px`;
    ring.style.height = `${p.offsetHeight}px`;
  }, [ringRef, focusedEl]);
  const ringSoon = useCallback(() => {
    cancelAnimationFrame(timers.current.ring ?? 0);
    timers.current.ring = requestAnimationFrame(() => {
      timers.current.ring = requestAnimationFrame(placeRing);
    });
  }, [placeRing]);
  const bump = useCallback(() => {
    const ring = ringRef.current;
    if (!ring) return;
    ring.classList.remove('bump');
    void ring.offsetWidth;
    ring.classList.add('bump');
  }, [ringRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure the ring whenever the layout inputs change
  useLayoutEffect(() => {
    placeRing();
    ringSoon();
  }, [ws, focus, zoom, areas, layoutKey, placeRing, ringSoon]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const ro = new ResizeObserver(ringSoon);
    ro.observe(el);
    const t1 = window.setTimeout(placeRing, 60);
    const t2 = window.setTimeout(placeRing, 800);
    return () => {
      ro.disconnect();
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [contentRef, placeRing, ringSoon]);

  /* ── FLIP animation across layout changes ── */
  const flip = useCallback(
    (mutate: () => void) => {
      const before = new Map<string, DOMRect>();
      for (const p of visPanes()) before.set(p.dataset.id ?? '', p.getBoundingClientRect());
      pendingFlip.current = before;
      mutate();
      requestAnimationFrame(() => {
        pendingFlip.current = null;
      });
    },
    [visPanes],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: FLIP runs on layout-affecting state changes
  useLayoutEffect(() => {
    const before = pendingFlip.current;
    pendingFlip.current = null;
    if (!before || !live.current.animate) return;
    const opt: KeyframeAnimationOptions = { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' };
    for (const p of visPanes()) {
      const b = before.get(p.dataset.id ?? '');
      if (!b) {
        p.animate(
          [
            { opacity: 0, transform: 'scale(.97)' },
            { opacity: 1, transform: 'none' },
          ],
          opt,
        );
        continue;
      }
      const a = p.getBoundingClientRect();
      const dx = b.left - a.left;
      const dy = b.top - a.top;
      const sx = b.width / a.width;
      const sy = b.height / a.height;
      if (
        Math.abs(dx) < 0.5 &&
        Math.abs(dy) < 0.5 &&
        Math.abs(sx - 1) < 0.01 &&
        Math.abs(sy - 1) < 0.01
      ) {
        continue;
      }
      p.animate(
        [
          { transformOrigin: '0 0', transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` },
          { transformOrigin: '0 0', transform: 'none' },
        ],
        opt,
      );
    }
  }, [areas, zoom, visPanes]);

  /* ── in-pane cursor while zoomed ── */
  const items = useCallback((): HTMLElement[] => {
    const { zoom: z } = live.current;
    const p = z ? wsEl()?.querySelector<HTMLElement>(`.pane[data-id="${z}"]`) : null;
    return Array.from(p?.querySelectorAll<HTMLElement>('.it') ?? []).filter(
      (e) => e.offsetParent !== null,
    );
  }, [wsEl]);
  const curSet = useCallback((el: HTMLElement | null) => {
    curEl.current?.removeAttribute('data-cur');
    curEl.current = el;
    if (el) {
      el.setAttribute('data-cur', '');
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the cursor when zoom or workspace changes
  useEffect(() => {
    curSet(null);
    if (!zoom) return;
    const id = requestAnimationFrame(() => curSet(items()[0] ?? null));
    return () => cancelAnimationFrame(id);
  }, [zoom, ws, items, curSet]);

  const adjust = useCallback((el: HTMLElement, d: number): boolean => {
    const input = el.matches('input[type="range"]')
      ? (el as HTMLInputElement)
      : el.querySelector<HTMLInputElement>('input[type="range"]');
    if (input) {
      const step = Number(input.step) || 1;
      const next = clamp(Number(input.value) + d * step, Number(input.min), Number(input.max));
      setNativeValue(input, next);
      return true;
    }
    const segs = Array.from(el.querySelectorAll<HTMLElement>('[data-seg]'));
    if (segs.length > 1 && !el.matches('[data-seg]')) {
      const i = segs.findIndex((x) => x.classList.contains('on'));
      segs[clamp((i < 0 ? 0 : i) + d, 0, segs.length - 1)].click();
      return true;
    }
    return false;
  }, []);
  const curMove = useCallback(
    (dir: Dir) => {
      const its = items();
      if (!its.length) return;
      const cur = curEl.current;
      if (!cur || !its.includes(cur)) {
        curSet(its[0]);
        return;
      }
      if ((dir === 'L' || dir === 'R') && adjust(cur, dir === 'R' ? 1 : -1)) return;
      const ni = nearest(
        its.map((e) => e.getBoundingClientRect()),
        its.indexOf(cur),
        dir,
      );
      if (ni >= 0) curSet(its[ni]);
    },
    [items, curSet, adjust],
  );
  const activate = useCallback(() => {
    const el = curEl.current;
    if (!el) return;
    if (el.matches('.pals,.acs,.row') && el.querySelector('[data-seg]')) {
      adjust(el, 1);
      return;
    }
    const field = el.querySelector<HTMLInputElement>('input:not([type="range"])');
    if (field && !el.querySelector('[data-hit]')) {
      field.focus();
      return;
    }
    (el.querySelector<HTMLElement>('[data-hit]') ?? el).click();
  }, [adjust]);
  const curCycle = useCallback(
    (d: number) => {
      const its = items();
      if (!its.length) return;
      const i = curEl.current ? its.indexOf(curEl.current) : -1;
      curSet(its[(i + d + its.length) % its.length]);
    },
    [items, curSet],
  );

  /* ── navigation ── */
  const focusPaneId = useCallback((id: string) => {
    const { ws: w } = live.current;
    setFocus((f) => (f[w] === id ? f : { ...f, [w]: id }));
  }, []);
  const focusDir = useCallback(
    (dir: Dir) => {
      const ps = visPanes();
      const ci = ps.indexOf(focusedEl() as HTMLElement);
      if (ci < 0) return;
      const ni = nearest(
        ps.map((p) => p.getBoundingClientRect()),
        ci,
        dir,
      );
      if (ni < 0) {
        bump();
        return;
      }
      const id = ps[ni].dataset.id ?? '';
      focusPaneId(id);
      msg(`focus → ${id}`);
    },
    [visPanes, focusedEl, bump, focusPaneId, msg],
  );
  const cyclePane = useCallback(
    (d: number) => {
      const ps = visPanes();
      if (live.current.zoom || ps.length === 0) return;
      const i = ps.indexOf(focusedEl() as HTMLElement);
      focusPaneId(ps[(i + d + ps.length) % ps.length].dataset.id ?? '');
    },
    [visPanes, focusedEl, focusPaneId],
  );
  const swapDir = useCallback(
    (dir: Dir) => {
      if (live.current.zoom) return;
      const ps = visPanes();
      const cur = focusedEl();
      const ci = cur ? ps.indexOf(cur) : -1;
      if (!cur || ci < 0) return;
      const ni = nearest(
        ps.map((p) => p.getBoundingClientRect()),
        ci,
        dir,
      );
      if (ni < 0) {
        bump();
        return;
      }
      const o = ps[ni];
      const fits = (el: HTMLElement, tgt: HTMLElement) => {
        const [mw, mh] = (el.dataset.min ?? '0,0').split(',').map(Number);
        return tgt.offsetWidth >= mw && tgt.offsetHeight >= mh;
      };
      if (!fits(cur, o) || !fits(o, cur)) {
        const bad = !fits(cur, o) ? cur : o;
        const [mw, mh] = (bad.dataset.min ?? '0,0').split(',');
        bump();
        msg(`swap blocked: ${bad.dataset.id} needs ≥ ${mw}×${mh}px`, 'warn');
        return;
      }
      const key = WORKSPACES[live.current.ws].key;
      const a = cur.dataset.id ?? '';
      const b = o.dataset.id ?? '';
      setSwapFlash(true);
      window.clearTimeout(timers.current.swap);
      timers.current.swap = window.setTimeout(() => setSwapFlash(false), 700);
      flip(() =>
        setAreas((prev) => {
          const m = prev[key] ?? {};
          return { ...prev, [key]: { ...m, [a]: m[b] ?? b, [b]: m[a] ?? a } };
        }),
      );
      msg(`swapped ${a} ⇄ ${b}`, 'ok');
    },
    [visPanes, focusedEl, bump, flip, msg],
  );
  const zoomPane = useCallback(
    (on: boolean) => {
      const { zoom: z } = live.current;
      if (on && !z) {
        const id = focusedEl()?.dataset.id;
        if (!id) return;
        flip(() => setZoom(id));
        msg(`zoom ${id} — ⏎ activate · esc back`);
      } else if (!on && z) {
        flip(() => setZoom(null));
        msg('unzoom');
      }
    },
    [focusedEl, flip, msg],
  );
  const zoomToggle = useCallback(
    (id: string) => {
      focusPaneId(id);
      const z = live.current.zoom;
      if (z) {
        flip(() => setZoom(null));
        msg('unzoom');
      } else {
        flip(() => setZoom(id));
        msg(`zoom ${id} — ⏎ activate · esc back`);
      }
    },
    [focusPaneId, flip, msg],
  );
  const goWs = useCallback(
    (target: number) => {
      const i = clamp(target, 0, live.current.wsCount - 1);
      const cur = live.current.ws;
      if (i === cur) return;
      setZoom(null);
      setEnter({ ws: i, dir: i > cur ? 'enter-r' : 'enter-l' });
      window.clearTimeout(timers.current.enter);
      timers.current.enter = window.setTimeout(() => setEnter(null), 340);
      setWs(i);
      msg(`workspace ${i + 1} · ${WORKSPACES[i].name}`);
    },
    [msg],
  );
  const resetLayout = useCallback(() => {
    flip(() => setAreas({}));
    msg('layout reset', 'ok');
  }, [flip, msg]);

  useEffect(() => {
    const t = timers.current;
    return () => {
      window.clearTimeout(t.enter);
      window.clearTimeout(t.swap);
      cancelAnimationFrame(t.ring ?? 0);
    };
  }, []);

  /** Handles tiling-navigation keys; returns true when the event was consumed. */
  const navKey = useCallback(
    (e: KeyboardEvent): boolean => {
      const k = e.key;
      const z = live.current.zoom;
      if (/^[0-9]$/.test(k)) {
        const n = k === '0' ? 9 : Number(k) - 1;
        if (n >= live.current.wsCount) return false;
        goWs(n);
        return true;
      }
      if (k === 'Escape') {
        if (z) zoomPane(false);
        return z !== null;
      }
      if (k === 'Enter') {
        e.preventDefault();
        if (!z) zoomPane(true);
        else activate();
        return true;
      }
      if (k === 'Tab') {
        e.preventDefault();
        if (z) curCycle(e.shiftKey ? -1 : 1);
        else cyclePane(e.shiftKey ? -1 : 1);
        return true;
      }
      const d = DIRS[k] ?? DIRS[k.toLowerCase()];
      if (d && (k.length > 1 || /^[hjkl]$/i.test(k))) {
        e.preventDefault();
        if (z) curMove(d);
        else if (e.shiftKey || /^[HJKL]$/.test(k)) swapDir(d);
        else focusDir(d);
        return true;
      }
      return false;
    },
    [goWs, zoomPane, activate, curCycle, cyclePane, curMove, swapDir, focusDir],
  );

  /** Root mousedown: keep focus off buttons, focus the clicked tile, move the zoom cursor. */
  const onMouseDown = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;
      if (t.closest('button') && !t.closest('[data-tl-native]')) e.preventDefault();
      const pane = t.closest<HTMLElement>('.pane');
      const { ws: w, zoom: z } = live.current;
      if (pane && Number(pane.dataset.ws) === w && (!z || pane.dataset.id === z)) {
        focusPaneId(pane.dataset.id ?? '');
      }
      const it = t.closest<HTMLElement>('.it');
      if (it && z && pane?.dataset.id === z) curSet(it);
    },
    [focusPaneId, curSet],
  );

  return {
    ws,
    focus,
    areas,
    zoom,
    enter,
    swapFlash,
    goWs,
    zoomPane,
    zoomToggle,
    resetLayout,
    navKey,
    onMouseDown,
    focusedEl,
  };
}
