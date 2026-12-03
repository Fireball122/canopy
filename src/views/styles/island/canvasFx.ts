import { clamp, mixRgb, type RGB, rgbToCss, WARM_RGB } from './model';

/** Sizes the backing store to the CSS box times `q` (dpr × stage scale); false when hidden. */
export function fitCanvas(c: HTMLCanvasElement, q: number): boolean {
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (!w) return false;
  const W = Math.round(w * q);
  const H = Math.round(h * q);
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  return true;
}

/** Radial spectrum around the album disc plus a progress ring. */
export function drawRadial(
  c: HTMLCanvasElement,
  fft: Float32Array,
  accent: RGB,
  progress: number,
  q: number,
): void {
  if (!fitCanvas(c, q)) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const W = c.clientWidth;
  const H = c.clientHeight;
  ctx.setTransform(q, 0, 0, q, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const cx = W / 2;
  const cy = H / 2;
  const r0 = 71;
  const n = 72;
  const bands = fft.length;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,.08)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r0 - 5, 0, Math.PI * 2);
  ctx.stroke();
  const accentCss = rgbToCss(accent);
  ctx.strokeStyle = accentCss;
  ctx.shadowColor = accentCss;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, r0 - 5, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2.8;
  for (let i = 0; i < n; i++) {
    const m = i < n / 2 ? i : n - 1 - i;
    const b = Math.min(bands - 1, Math.floor((m / (n / 2)) * 30) + 1);
    const v = fft[b] * 0.75 + fft[Math.min(bands - 1, b + 1)] * 0.25;
    const len = 3 + v * (W / 2 - r0 - 4);
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + Math.PI / n;
    ctx.strokeStyle = rgbToCss(mixRgb(accent, WARM_RGB, clamp(v * 1.25 - 0.15, 0, 1)));
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
    ctx.stroke();
  }
}

/** Soft bar spectrum behind the lyrics. */
export function drawAmbient(c: HTMLCanvasElement, fft: Float32Array, accent: RGB, q: number): void {
  if (!fitCanvas(c, q)) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const W = c.clientWidth;
  const H = c.clientHeight;
  ctx.setTransform(q, 0, 0, q, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const bw = W / fft.length;
  const g = ctx.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, rgbToCss(accent));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  for (let i = 0; i < fft.length; i++) {
    const h = 4 + fft[i] * (H - 6);
    ctx.beginPath();
    ctx.roundRect(i * bw + 2, H - h, bw - 4, h, 3);
    ctx.fill();
  }
}
