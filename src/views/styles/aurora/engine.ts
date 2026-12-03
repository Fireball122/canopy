import { type AuroraTheme, buildTheme, CANOPY_PALETTE, clamp, css, lerp, type RGB } from './color';

export const FFT_BINS = 48;

export type FrameCallback = (engine: AuroraEngine, now: number) => void;

/** Colours the canvases draw with; they chase the target theme exponentially. */
interface LiveColors {
  blobs: RGB[];
  base: RGB;
  vis: RGB[];
}

const copyColors = (c: RGB[]): RGB[] => c.map((v): RGB => [v[0], v[1], v[2]]);

const chase = (a: RGB, b: RGB, k: number): void => {
  a[0] += (b[0] - a[0]) * k;
  a[1] += (b[1] - a[1]) * k;
  a[2] += (b[2] - a[2]) * k;
};

const INITIAL_THEME = buildTheme(CANOPY_PALETTE, 'dark', 1);

/**
 * Owns the single requestAnimationFrame loop of the shell: it crossfades the palette, smooths the
 * live spectrum, paints the aurora backdrop and drives every registered canvas painter. All of it
 * pauses while the panel is closed or the document is hidden.
 */
export class AuroraEngine {
  /** Palette the canvases are painting right now. */
  readonly cur: LiveColors = {
    blobs: copyColors(INITIAL_THEME.blobs),
    base: [...INITIAL_THEME.base],
    vis: copyColors(INITIAL_THEME.vis),
  };
  /** Smoothed spectrum, 0..1 per bin. */
  readonly fft = new Float32Array(FFT_BINS);
  /** Mean of the lowest bins: kicks the backdrop and the cover glow. */
  bass = 0;
  playing = false;
  /** Aurora drift speed multiplier (0 freezes the drift). */
  speed = 1;
  /** False when the user disabled animations: palette snaps, no drift, no parallax. */
  animate = true;
  parallax = true;
  /** Visualizer gain (settings.visualizerSensitivity). */
  viz = 1;

  private target: LiveColors = {
    blobs: copyColors(INITIAL_THEME.blobs),
    base: [...INITIAL_THEME.base],
    vis: copyColors(INITIAL_THEME.vis),
  };
  private dark = true;
  private bands: readonly number[] = [];
  private phase = 0;
  private last = 0;
  private raf = 0;
  private active = true;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private px = 0;
  private py = 0;
  private tpx = 0;
  private tpy = 0;
  private readonly callbacks = new Set<FrameCallback>();
  private readonly parallaxEls = new Map<HTMLElement, number>();
  private readonly blobGeo = new Float64Array(15);

  /** Retarget the palette. `snap` jumps instantly (first paint / animations disabled). */
  setTheme(theme: AuroraTheme, snap = false): void {
    this.dark = theme.dark;
    this.target = {
      blobs: copyColors(theme.blobs),
      base: [...theme.base],
      vis: copyColors(theme.vis),
    };
    if (snap || !this.animate) {
      this.cur.blobs.forEach((c, i) => {
        c[0] = this.target.blobs[i][0];
        c[1] = this.target.blobs[i][1];
        c[2] = this.target.blobs[i][2];
      });
      this.cur.vis.forEach((c, i) => {
        c[0] = this.target.vis[i][0];
        c[1] = this.target.vis[i][1];
        c[2] = this.target.vis[i][2];
      });
      this.cur.base = [...this.target.base];
    }
  }

  setBands(bands: readonly number[]): void {
    this.bands = bands;
  }

  attach(canvas: HTMLCanvasElement, root: HTMLElement): () => void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) {
      console.warn('[aurora] 2D canvas unavailable; backdrop disabled');
    }
    // Cached on resize so pointermove never forces layout.
    let r = root.getBoundingClientRect();
    const resizeObserver = new ResizeObserver(() => {
      r = root.getBoundingClientRect();
    });
    resizeObserver.observe(root);
    const onMove = (e: PointerEvent) => {
      this.tpx = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
      this.tpy = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
    };
    const onVisibility = () => this.refresh();
    root.addEventListener('pointermove', onMove);
    document.addEventListener('visibilitychange', onVisibility);
    this.refresh();
    return () => {
      resizeObserver.disconnect();
      root.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVisibility);
      this.stop();
      this.canvas = null;
      this.ctx = null;
    };
  }

  /** Panel open/closed: nothing is drawn while closed. */
  setActive(active: boolean): void {
    this.active = active;
    this.refresh();
  }

  onFrame(cb: FrameCallback): () => void {
    this.callbacks.add(cb);
    return () => {
      this.callbacks.delete(cb);
    };
  }

  addParallax(el: HTMLElement, mult: number): () => void {
    this.parallaxEls.set(el, mult);
    return () => {
      this.parallaxEls.delete(el);
      el.style.translate = '';
    };
  }

  private refresh(): void {
    const shouldRun = this.active && !document.hidden && this.canvas !== null;
    if (shouldRun && this.raf === 0) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } else if (!shouldRun) {
      this.stop();
    }
  }

  private stop(): void {
    if (this.raf !== 0) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private readonly tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.animate) {
      this.phase += dt * 1000 * this.speed;
    }
    this.stepFft(dt);
    this.stepColors(dt);
    this.stepParallax(dt);
    this.drawAurora();
    for (const cb of this.callbacks) {
      cb(this, now);
    }
  };

  private stepFft(dt: number): void {
    const src = this.bands;
    const n = src.length;
    const f60 = dt * 60;
    let b = 0;
    for (let i = 0; i < FFT_BINS; i++) {
      let tgt = 0.015;
      if (this.playing && n > 0) {
        const pos = (i / (FFT_BINS - 1)) * (n - 1);
        const i0 = Math.floor(pos);
        const i1 = Math.min(n - 1, i0 + 1);
        const v = lerp(src[i0] ?? 0, src[i1] ?? 0, pos - i0);
        tgt = clamp(v * this.viz, 0, 1);
      }
      const cur = this.fft[i];
      const a = tgt > cur ? 0.38 : 0.1;
      this.fft[i] = lerp(cur, tgt, 1 - (1 - a) ** f60);
      if (i < 6) b += this.fft[i];
    }
    this.bass = b / 6;
  }

  private stepColors(dt: number): void {
    const k = this.animate ? 1 - 0.0025 ** dt : 1;
    const blobs = this.cur.blobs;
    for (let i = 0; i < blobs.length; i++) chase(blobs[i], this.target.blobs[i], k);
    const vis = this.cur.vis;
    for (let i = 0; i < vis.length; i++) chase(vis[i], this.target.vis[i], k);
    chase(this.cur.base, this.target.base, k);
  }

  private stepParallax(dt: number): void {
    const f60 = dt * 60;
    if (this.parallax && this.animate) {
      const k = 1 - (1 - 0.06) ** f60;
      this.px += (this.tpx - this.px) * k;
      this.py += (this.tpy - this.py) * k;
    } else {
      const decay = 0.9 ** f60;
      this.px *= decay;
      this.py *= decay;
    }
    if (this.canvas) {
      this.canvas.style.transform = `translate(${(-this.px * 10).toFixed(2)}px,${(-this.py * 7).toFixed(2)}px)`;
    }
    for (const [el, m] of this.parallaxEls) {
      el.style.translate = `${(this.px * m).toFixed(2)}px ${(this.py * m * 0.7).toFixed(2)}px`;
    }
  }

  private drawAurora(): void {
    const ctx = this.ctx;
    const canvas = this.canvas;
    if (!ctx || !canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    const T = this.phase * 0.0001;
    const bass = this.bass;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = css(this.cur.base);
    ctx.fillRect(0, 0, w, h);
    const geo = this.blobGeo;
    geo[0] = 0.18 + 0.2 * Math.sin(T * 1.1);
    geo[1] = 0.3 + 0.28 * Math.cos(T * 0.9);
    geo[2] = 0.66;
    geo[3] = 0.82 + 0.16 * Math.cos(T * 0.8 + 2);
    geo[4] = 0.22 + 0.3 * Math.sin(T * 1.2 + 1);
    geo[5] = 0.6;
    geo[6] = 0.52 + 0.28 * Math.sin(T * 0.7 + 4);
    geo[7] = 0.95 + 0.15 * Math.cos(T);
    geo[8] = 0.7;
    geo[9] = 0.08 + 0.14 * Math.cos(T * 1.3 + 5);
    geo[10] = 0.92 - 0.22 * Math.sin(T * 0.6);
    geo[11] = 0.55;
    geo[12] = 0.6 + 0.3 * Math.cos(T * 0.5 + 1);
    geo[13] = 0.55 + 0.25 * Math.sin(T * 0.75);
    geo[14] = 0.42;
    for (let i = 0; i < 5; i++) {
      const x = geo[i * 3];
      const y = geo[i * 3 + 1];
      const r = geo[i * 3 + 2];
      const c = this.cur.blobs[i % 4];
      const R = r * w * (1 + bass * 0.1 * (i % 2 ? 1 : -0.4));
      const g = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, R);
      g.addColorStop(0, css(c, i === 4 ? 0.5 : 0.92));
      g.addColorStop(0.5, css(c, 0.38));
      g.addColorStop(1, css(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    const hx = w * (0.5 + 0.3 * Math.sin(T * 0.9));
    const hl = ctx.createRadialGradient(hx, h * 0.1, 0, hx, h * 0.1, w * 0.4);
    hl.addColorStop(0, this.dark ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.55)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.fillRect(0, 0, w, h);
  }
}
