import { clamp } from './storage';

export const BANDS = 40;

/** Smoothed spectrum shared by every visualizer (the host reports 0..1 per band). */
export const FFT = new Float32Array(BANDS);

export function updateFFT(bands: readonly number[], playing: boolean, sensitivity: number): void {
  const length = bands.length;
  for (let i = 0; i < BANDS; i++) {
    const raw = playing && length > 0 ? (bands[Math.floor((i * length) / BANDS)] ?? 0) : 0;
    const target = clamp(raw * sensitivity, 0, 1);
    FFT[i] += (target - FFT[i]) * (target > FFT[i] ? 0.55 : 0.1);
  }
}

export interface FittedCanvas {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}

/** Sizes the backing store to the CSS box (DPR aware) and clears it. */
export function fitCanvas(canvas: HTMLCanvasElement): FittedCanvas | null {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  const dpr = window.devicePixelRatio || 1;
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export interface VizColors {
  accent: string;
  warm: string;
  /** Accent hue in degrees, used by the radial visualizer. */
  hue: number;
  /** Light theme: spokes are drawn on a near-white card and need a darker shade. */
  light: boolean;
}

export function drawBars(
  canvas: HTMLCanvasElement,
  count: number,
  gap: number,
  colors: VizColors,
): void {
  const fitted = fitCanvas(canvas);
  if (!fitted) return;
  const { ctx, w, h } = fitted;
  const bw = (w - gap * (count - 1)) / count;
  const gradient = ctx.createLinearGradient(0, h, 0, 0);
  gradient.addColorStop(0, colors.accent);
  gradient.addColorStop(1, colors.warm);
  ctx.fillStyle = gradient;
  for (let i = 0; i < count; i++) {
    const v = FFT[Math.floor((i * BANDS) / count)];
    const bh = Math.max(2.5, v * h * 0.95);
    ctx.beginPath();
    ctx.roundRect(i * (bw + gap), h - bh, bw, bh, Math.min(bw / 2, 3));
    ctx.fill();
  }
}

export function drawRing(canvas: HTMLCanvasElement, progress: number, colors: VizColors): void {
  const fitted = fitCanvas(canvas);
  if (!fitted) return;
  const { ctx, w, h } = fitted;
  const cx = w / 2;
  const cy = h / 2;
  const inner = Math.min(w, h) * 0.5 * 0.6;
  const outer = Math.min(w, h) * 0.5 - 3;
  const spokes = 80;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, w / 70);
  for (let i = 0; i < spokes; i++) {
    const band = i < 40 ? i : 79 - i;
    const v = FFT[band];
    const angle = (i / spokes) * Math.PI * 2 - Math.PI / 2;
    const len = 3 + v * (outer - inner - 3);
    const lightness = colors.light ? 36 : 58 + v * 10;
    ctx.strokeStyle = `hsl(${colors.hue - v * 58} ${58 + v * 22}% ${lightness}%)`;
    ctx.globalAlpha = 0.55 + v * 0.45;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * (inner + len), cy + Math.sin(angle) * (inner + len));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = colors.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, inner - 5, -Math.PI / 2, -Math.PI / 2 + clamp(progress, 0, 1) * Math.PI * 2);
  ctx.stroke();
}

/** Time formatter shared by the seek readouts: `m:ss`. */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
