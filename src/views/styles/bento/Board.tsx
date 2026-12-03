import {
  memo,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type CellPos, COLS, GAP, pack, type Rect, ROWS, rectOf, sizeOf, WIDGETS } from './catalog';
import { Icon } from './icons';
import { resolveHue, useBentoTheme } from './theme';
import { useTick } from './ticker';
import type { BoardItem, CssVars, WidgetId, WidgetSize } from './types';
import { renderWidget } from './widgets';

interface BoardProps {
  items: BoardItem[];
  editing: boolean;
  /** Increments whenever the whole board is replaced (profile switch, first mount). */
  staggerKey: number;
  onReorder: (items: BoardItem[]) => void;
  onResize: (id: WidgetId, size: WidgetSize) => void;
  onRemove: (id: WidgetId) => void;
}

interface DragState {
  id: WidgetId;
  card: HTMLElement;
  ox: number;
  oy: number;
  sx: number;
  sy: number;
  moved: boolean;
  x: number;
  y: number;
  scroll: number;
}

const SIZES: readonly WidgetSize[] = ['S', 'M', 'L'];

/** Widget body is memoised so moving/resizing a card never re-renders its content. */
const WidgetBody = memo(function WidgetBody({ id }: { id: WidgetId }) {
  return <>{renderWidget(id)}</>;
});

function useNextFrames(frames: number): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => {
    let left = frames;
    let handle = 0;
    const step = () => {
      left -= 1;
      if (left <= 0) setDone(true);
      else handle = requestAnimationFrame(step);
    };
    handle = requestAnimationFrame(step);
    return () => cancelAnimationFrame(handle);
  }, [frames]);
  return done;
}

interface CardProps {
  item: BoardItem;
  rect: Rect;
  rowOne: boolean;
  hue: number;
  index: number;
  stagger: boolean;
  dragging: boolean;
  resizing: boolean;
  settling: boolean;
  leaving?: boolean;
  onEditPointerDown?: (event: PointerEvent<HTMLDivElement>, item: BoardItem) => void;
  onEditPointerMove?: (event: PointerEvent<HTMLDivElement>) => void;
  onEditPointerEnd?: (event: PointerEvent<HTMLDivElement>) => void;
  onResizeStart?: (event: PointerEvent<HTMLSpanElement>, item: BoardItem) => void;
  onResizeMove?: (event: PointerEvent<HTMLSpanElement>) => void;
  onResizeEnd?: (event: PointerEvent<HTMLSpanElement>) => void;
  onResize?: (id: WidgetId, size: WidgetSize) => void;
  onRemove?: (id: WidgetId) => void;
}

function Card(props: CardProps) {
  const { item, rect, rowOne, hue, index, stagger, dragging, resizing, settling, leaving } = props;
  const def = WIDGETS[item.id];
  const [wiggle] = useState(() => -Math.random() * 0.3);
  // New cards mount invisible and fade/scale in on the next paint.
  const entered = useNextFrames(2);
  // Cards that are being removed start visible, then fade out.
  const fading = useNextFrames(2);

  const cls = [
    'w',
    'card',
    rowOne ? 'r1' : '',
    entered || leaving ? '' : 'enter',
    leaving && fading ? 'leaving' : '',
    dragging ? 'dragging' : '',
    resizing ? 'resizing' : '',
    settling ? 'settle' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style: CssVars = {
    '--h': hue,
    '--wd': `${wiggle}s`,
    translate: `${rect.x}px ${rect.y}px`,
    width: rect.w,
    height: rect.h,
  };
  if (stagger) style.transitionDelay = `${index * 26}ms`;

  return (
    <article className={cls} data-size={item.s} data-id={item.id} style={style}>
      <div className="w-in">
        <WidgetBody id={item.id} />
      </div>
      <div
        className="w-edit"
        onPointerDown={(e) => props.onEditPointerDown?.(e, item)}
        onPointerMove={props.onEditPointerMove}
        onPointerUp={props.onEditPointerEnd}
        onPointerCancel={props.onEditPointerEnd}
      >
        <button
          type="button"
          className="w-x"
          aria-label={`Remove ${def.name}`}
          title="Remove"
          onClick={() => props.onRemove?.(item.id)}
        >
          <Icon name="x" />
        </button>
        <span className="w-name">{def.name}</span>
        <div className="w-sz">
          {SIZES.map((size) => (
            <button
              key={size}
              type="button"
              className={size === item.s ? 'on' : ''}
              aria-label={`${def.name} size ${size}`}
              aria-pressed={size === item.s}
              onClick={() => props.onResize?.(item.id, size)}
            >
              {size}
            </button>
          ))}
        </div>
        <span
          className="w-rs"
          onPointerDown={(e) => props.onResizeStart?.(e, item)}
          onPointerMove={props.onResizeMove}
          onPointerUp={props.onResizeEnd}
          onPointerCancel={props.onResizeEnd}
        >
          <Icon name="grip" />
        </span>
      </div>
    </article>
  );
}

function LeavingCard({ item, rect, hue }: { item: BoardItem; rect: Rect; hue: number }) {
  return (
    <Card
      item={item}
      rect={rect}
      rowOne={sizeOf(item)[1] === 1}
      hue={hue}
      index={0}
      stagger={false}
      dragging={false}
      resizing={false}
      settling={false}
      leaving
    />
  );
}

/** Picks the list position whose packed slot is closest to the dragged card's centre. */
function bestIndex(
  items: readonly BoardItem[],
  dragged: BoardItem,
  cx: number,
  cy: number,
  current: number,
  cw: number,
  ch: number,
): number {
  const rest = items.filter((i) => i.id !== dragged.id);
  let best = current;
  let bestDist = Number.POSITIVE_INFINITY;
  let currentDist = Number.POSITIVE_INFINITY;
  for (let k = 0; k <= rest.length; k++) {
    const list = rest.slice();
    list.splice(k, 0, dragged);
    const pos: CellPos | undefined = pack(list).pos[dragged.id];
    if (!pos) continue;
    const r = rectOf(pos, sizeOf(dragged), cw, ch);
    const dist = (r.x + r.w / 2 - cx) ** 2 + (r.y + r.h / 2 - cy) ** 2;
    if (k === current) currentDist = dist;
    if (dist < bestDist) {
      bestDist = dist;
      best = k;
    }
  }
  return bestDist < currentDist * 0.8 ? best : current;
}

export function Board({ items, editing, staggerKey, onReorder, onResize, onRemove }: BoardProps) {
  const theme = useBentoTheme();
  const boardRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [cell, setCell] = useState({ cw: 60, ch: 50 });
  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [resizeId, setResizeId] = useState<WidgetId | null>(null);
  const [settleId, setSettleId] = useState<WidgetId | null>(null);
  const [staggering, setStaggering] = useState(true);
  const [leaving, setLeaving] = useState<Array<{ item: BoardItem; rect: Rect; key: number }>>([]);
  const drag = useRef<DragState | null>(null);
  const settleTimer = useRef(0);
  const leaveTimers = useRef(new Set<number>());
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Measure the 12x6 cell size from the board box.
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => {
      const cw = (board.clientWidth - GAP * (COLS - 1)) / COLS;
      const ch = (board.clientHeight - GAP * (ROWS - 1)) / ROWS;
      if (cw > 0 && ch > 0) setCell((c) => (c.cw === cw && c.ch === ch ? c : { cw, ch }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    return () => observer.disconnect();
  }, []);

  const { cw, ch } = cell;
  const packed = useMemo(() => pack(items), [items]);
  const rows = Math.max(ROWS, packed.rows);
  const rects = useMemo(() => {
    const map = new Map<WidgetId, Rect>();
    for (const item of items) {
      const pos = packed.pos[item.id];
      if (pos) map.set(item.id, rectOf(pos, sizeOf(item), cw, ch));
    }
    return map;
  }, [items, packed, cw, ch]);

  // Cards that disappear from the list fade out where they were instead of vanishing.
  const previous = useRef<{ items: BoardItem[]; rects: Map<WidgetId, Rect> }>({
    items,
    rects,
  });
  const leaveKey = useRef(0);
  useLayoutEffect(() => {
    const prev = previous.current;
    const removed = prev.items.filter((p) => !items.some((i) => i.id === p.id));
    if (removed.length > 0) {
      const born = removed.flatMap((item) => {
        const rect = prev.rects.get(item.id);
        return rect ? [{ item, rect, key: leaveKey.current++ }] : [];
      });
      setLeaving((list) => [...list, ...born]);
      const keys = new Set(born.map((b) => b.key));
      const timer = window.setTimeout(() => {
        leaveTimers.current.delete(timer);
        setLeaving((list) => list.filter((l) => !keys.has(l.key)));
      }, 380);
      leaveTimers.current.add(timer);
    }
    const added = items.filter((i) => !prev.items.some((p) => p.id === i.id));
    const board = boardRef.current;
    if (added.length === 1 && prev.items.length > 0 && board) {
      const rect = rects.get(added[0].id);
      if (
        rect &&
        (rect.y + rect.h > board.scrollTop + board.clientHeight || rect.y < board.scrollTop)
      ) {
        board.scrollTo({ top: Math.max(0, rect.y - 8), behavior: 'smooth' });
      }
    }
    previous.current = { items, rects };
  }, [items, rects]);

  // Whole-board swaps cascade in; the delay is cleared afterwards so later moves are instant.
  // biome-ignore lint/correctness/useExhaustiveDependencies: restarts on every new staggerKey
  useEffect(() => {
    setStaggering(true);
    const id = window.setTimeout(() => setStaggering(false), 900);
    return () => window.clearTimeout(id);
  }, [staggerKey]);

  useEffect(
    () => () => {
      window.clearTimeout(settleTimer.current);
      for (const timer of leaveTimers.current) window.clearTimeout(timer);
      leaveTimers.current.clear();
    },
    [],
  );

  // Edge auto-scroll while dragging.
  useTick(() => {
    const d = drag.current;
    const board = boardRef.current;
    if (d?.moved && d.scroll !== 0 && board) board.scrollTop += d.scroll;
  });

  const onEditPointerDown = (event: PointerEvent<HTMLDivElement>, item: BoardItem) => {
    const target = event.target as HTMLElement;
    if (target.closest('button') || target.closest('.w-rs')) return;
    const card = event.currentTarget.closest<HTMLElement>('.w');
    if (!card) return;
    const box = card.getBoundingClientRect();
    drag.current = {
      id: item.id,
      card,
      ox: event.clientX - box.left,
      oy: event.clientY - box.top,
      sx: event.clientX,
      sy: event.clientY,
      moved: false,
      x: 0,
      y: 0,
      scroll: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onEditPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const inner = innerRef.current;
    const board = boardRef.current;
    if (!d || !inner || !board) return;
    if (!d.moved) {
      if (Math.hypot(event.clientX - d.sx, event.clientY - d.sy) < 5) return;
      d.moved = true;
      setDragId(d.id);
    }
    const origin = inner.getBoundingClientRect();
    d.x = event.clientX - origin.left - d.ox;
    d.y = event.clientY - origin.top - d.oy;
    d.card.style.translate = `${d.x}px ${d.y}px`;
    const list = itemsRef.current;
    const index = list.findIndex((i) => i.id === d.id);
    const item = list[index];
    if (!item) return;
    const size = sizeOf(item);
    const centreX = d.x + (size[0] * cw + (size[0] - 1) * GAP) / 2;
    const centreY = d.y + (size[1] * ch + (size[1] - 1) * GAP) / 2;
    const target = bestIndex(list, item, centreX, centreY, index, cw, ch);
    if (target !== index) {
      const next = list.slice();
      next.splice(index, 1);
      next.splice(target, 0, item);
      onReorder(next);
    }
    const bounds = board.getBoundingClientRect();
    if (event.clientY < bounds.top + 26) d.scroll = -6;
    else if (event.clientY > bounds.bottom - 26) d.scroll = 6;
    else d.scroll = 0;
  };

  const onEditPointerEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    setDragId(null);
    setSettleId(d.id);
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => setSettleId(null), 450);
  };

  const resizing = useRef<{ id: WidgetId; card: HTMLElement } | null>(null);

  const onResizeStart = (event: PointerEvent<HTMLSpanElement>, item: BoardItem) => {
    event.stopPropagation();
    const card = event.currentTarget.closest<HTMLElement>('.w');
    if (!card) return;
    resizing.current = { id: item.id, card };
    setResizeId(item.id);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onResizeMove = (event: PointerEvent<HTMLSpanElement>) => {
    const r = resizing.current;
    if (!r) return;
    const box = r.card.getBoundingClientRect();
    const wantCols = (event.clientX - box.left + GAP) / (cw + GAP);
    const wantRows = (event.clientY - box.top + GAP) / (ch + GAP);
    const def = WIDGETS[r.id];
    let best: WidgetSize = 'S';
    let bestDist = Number.POSITIVE_INFINITY;
    for (const size of SIZES) {
      const [w, h] = def.sizes[size];
      const dist = Math.abs(w - wantCols) + Math.abs(h - wantRows) * 1.3;
      if (dist < bestDist) {
        bestDist = dist;
        best = size;
      }
    }
    onResize(r.id, best);
  };

  const onResizeEnd = () => {
    resizing.current = null;
    setResizeId(null);
  };

  const cells = useMemo(() => {
    const out: Array<{ key: number; style: CssVars }> = [];
    for (let k = 0; k < COLS * rows; k++) {
      const r = rectOf({ x: k % COLS, y: Math.floor(k / COLS) }, [1, 1], cw, ch);
      out.push({ key: k, style: { left: r.x, top: r.y, width: r.w, height: r.h } });
    }
    return out;
  }, [rows, cw, ch]);

  const dragging = drag.current;
  const ghostRect = dragId ? rects.get(dragId) : undefined;
  const ghostStyle: CssVars = ghostRect
    ? { translate: `${ghostRect.x}px ${ghostRect.y}px`, width: ghostRect.w, height: ghostRect.h }
    : {};

  return (
    <div className="board" ref={boardRef}>
      <div className="bi" ref={innerRef} style={{ height: rows * ch + (rows - 1) * GAP }}>
        <div className="slots">
          {cells.map((c) => (
            <i key={c.key} style={c.style} />
          ))}
        </div>
        <div className={ghostRect ? 'ghost on' : 'ghost'} style={ghostStyle} />
        {items.map((item, index) => {
          const base = rects.get(item.id);
          if (!base) return null;
          const rect =
            dragging?.moved && dragging.id === item.id
              ? { ...base, x: dragging.x, y: dragging.y }
              : base;
          return (
            <Card
              key={item.id}
              item={item}
              rect={rect}
              rowOne={sizeOf(item)[1] === 1}
              hue={resolveHue(theme, WIDGETS[item.id].hue)}
              index={index}
              stagger={staggering}
              dragging={dragId === item.id}
              resizing={resizeId === item.id}
              settling={settleId === item.id}
              onEditPointerDown={editing ? onEditPointerDown : undefined}
              onEditPointerMove={onEditPointerMove}
              onEditPointerEnd={onEditPointerEnd}
              onResizeStart={onResizeStart}
              onResizeMove={onResizeMove}
              onResizeEnd={onResizeEnd}
              onResize={onResize}
              onRemove={onRemove}
            />
          );
        })}
        {leaving.map((l) => (
          <LeavingCard
            key={`leave-${l.key}`}
            item={l.item}
            rect={l.rect}
            hue={resolveHue(theme, WIDGETS[l.item.id].hue)}
          />
        ))}
      </div>
    </div>
  );
}
