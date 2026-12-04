import { type PointerEvent, useEffect, useRef } from 'react';
import { useIsland } from './context';
import { Icon } from './icons';
import { SCENES } from './model';

const BASE = 40;
const GAP = 4;
const PAD = 8;
const SIGMA = 46;

interface DockState {
  widths: number[];
  /** cursor x relative to the dock centre in stage px, null when the cursor is away */
  cursor: number | null;
  ix: number;
  iw: number;
  vx: number;
  vw: number;
  ready: boolean;
}

/** Scene dock: gaussian icon magnification and a spring-driven active indicator. */
export const Dock = () => {
  const { tab, goTab, prefs, mode, scale, registerFrame, sceneCount } = useIsland();
  const navRef = useRef<HTMLElement>(null);
  const indRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const state = useRef<DockState>({
    widths: SCENES.map(() => BASE),
    cursor: null,
    ix: 0,
    iw: BASE,
    vx: 0,
    vw: 0,
    ready: false,
  });
  const tabRef = useRef(tab);
  const magRef = useRef(prefs.nums.mag);
  tabRef.current = tab;
  magRef.current = prefs.nums.mag;
  const visible = mode === 'full';

  useEffect(() => {
    if (!visible) return;
    return registerFrame((dt) => {
      const s = state.current;
      const n = sceneCount;
      const max = magRef.current;
      const k = 1 - Math.exp(-dt * (s.cursor === null ? 10 : 22));
      for (let i = 0; i < n; i++) {
        const centre = (i - (n - 1) / 2) * (BASE + GAP);
        const target =
          s.cursor === null
            ? BASE
            : BASE + (max - BASE) * Math.exp(-((s.cursor - centre) ** 2) / (2 * SIGMA * SIGMA));
        const next = s.widths[i] + (target - s.widths[i]) * k;
        if (Math.abs(next - s.widths[i]) > 0.02) {
          s.widths[i] = next;
          const item = itemRefs.current[i];
          const icon = item?.firstElementChild as HTMLElement | null | undefined;
          if (item && icon) {
            item.style.width = `${next.toFixed(2)}px`;
            item.style.height = `${next.toFixed(2)}px`;
            icon.style.transform = `scale(${(next / BASE).toFixed(4)})`;
          }
        }
      }
      const active = tabRef.current;
      let xt = PAD;
      for (let i = 0; i < active; i++) xt += s.widths[i] + GAP;
      const wt = s.widths[active];
      if (!s.ready) {
        s.ix = xt;
        s.iw = wt;
        s.ready = true;
      }
      const K = 380;
      const C = 2 * Math.sqrt(K) * 0.58;
      const sub = 2;
      const h = dt / sub;
      for (let i = 0; i < sub; i++) {
        s.vx += ((xt - s.ix) * K - C * s.vx) * h;
        s.ix += s.vx * h;
        s.vw += ((wt - s.iw) * K - C * s.vw) * h;
        s.iw += s.vw * h;
      }
      const ind = indRef.current;
      if (ind) {
        ind.style.width = `${s.iw.toFixed(2)}px`;
        ind.style.height = `${s.iw.toFixed(2)}px`;
        ind.style.transform = `translateX(${s.ix.toFixed(2)}px)`;
      }
    });
  }, [visible, registerFrame, sceneCount]);

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    state.current.cursor = (e.clientX - (r.left + r.width / 2)) / scale.current;
  };

  return (
    <div className="dock-wrap">
      <nav
        className="dock"
        aria-label="Scenes"
        ref={navRef}
        onPointerMove={onPointerMove}
        onPointerLeave={() => {
          state.current.cursor = null;
        }}
      >
        <i className="dock-ind" ref={indRef} aria-hidden="true" />
        {SCENES.slice(0, sceneCount).map((scene, i) => (
          <button
            type="button"
            key={scene.id}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            className={`d-item${i === tab ? ' on' : ''}`}
            aria-label={scene.name}
            aria-current={i === tab ? 'page' : undefined}
            onClick={() => goTab(i)}
          >
            <div className="d-ico">
              <Icon name={scene.icon} size={22} />
            </div>
            <span className="d-label">
              {scene.name}
              <kbd>{(i + 1) % 10}</kbd>
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
};
