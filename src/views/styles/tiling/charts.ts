import type { CanvasColors } from './palettes';
import type { Spectrum } from './spectrum';
import { clamp } from './util';

export interface HourlyPoint {
  label: string;
  value: number;
  valueText: string;
}

export interface DrawEnv {
  colors: CanvasColors;
  spectrum: Spectrum;
  series: number[][];
  hourly: HourlyPoint[];
  fontMono: string;
}

export type DrawFn = (ctx: CanvasRenderingContext2D, w: number, h: number, env: DrawEnv) => void;

function bars(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  env: DrawEnv,
  gap: number,
  sg: number,
  seg: number,
  big: boolean,
): void {
  const { colors: C, spectrum } = env;
  const n = spectrum.bands.length;
  const bw = (w - gap * (n - 1)) / n;
  // Keep the frequency labels clear of tall bars.
  const room = big ? h - 12 : h;
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, `${C.acc}88`);
  g.addColorStop(0.55, C.acc);
  g.addColorStop(1, C.peach);
  ctx.fillStyle = g;
  for (let i = 0; i < n; i++) {
    const bh = Math.max(1, spectrum.bands[i] * room);
    ctx.fillRect(i * (bw + gap), h - bh, bw, bh);
  }
  ctx.fillStyle = C.text;
  for (let i = 0; i < n; i++) {
    const y = h - spectrum.peaks[i] * room - 2;
    if (spectrum.peaks[i] > 0.03) ctx.fillRect(i * (bw + gap), y, bw, 1.5);
  }
  ctx.globalCompositeOperation = 'destination-out';
  const step = seg + sg;
  for (let y = h; y > 0; y -= step) ctx.fillRect(0, y - step, w, sg);
  ctx.globalCompositeOperation = 'source-over';
  if (big) {
    ctx.fillStyle = C.dim;
    ctx.font = '8px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('20Hz', 2, 8);
    ctx.textAlign = 'right';
    ctx.fillText('20kHz', w - 2, 8);
  }
}

export const drawBars: DrawFn = (ctx, w, h, env) => bars(ctx, w, h, env, 3, 1, 3, false);
export const drawBarsBig: DrawFn = (ctx, w, h, env) => bars(ctx, w, h, env, 5, 1, 4, true);

function spark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  env: DrawEnv,
  cols: string[],
  max: number,
): void {
  const C = env.colors;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.setLineDash([1, 3]);
  for (let i = 1; i < 4; i++) {
    const y = Math.round((h * i) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  env.series.forEach((s, k) => {
    const n = s.length;
    if (n < 2) return;
    const st = w / (n - 1);
    const pts = s.map((v, i): [number, number] => [i * st, h - 1 - clamp(v / max, 0, 1) * (h - 4)]);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `${cols[k]}55`);
    g.addColorStop(1, `${cols[k]}00`);
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
    });
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
    });
    ctx.strokeStyle = cols[k];
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    const l = pts[pts.length - 1];
    ctx.fillStyle = cols[k];
    ctx.fillRect(l[0] - 2, l[1] - 2, 3, 3);
  });
}

export const drawCpu: DrawFn = (ctx, w, h, env) => spark(ctx, w, h, env, [env.colors.acc], 100);
export const drawMem: DrawFn = (ctx, w, h, env) => spark(ctx, w, h, env, [env.colors.blue], 100);
export const drawGpu: DrawFn = (ctx, w, h, env) => spark(ctx, w, h, env, [env.colors.mauve], 100);
export const drawNet: DrawFn = (ctx, w, h, env) => {
  const peak = Math.max(800, ...env.series[0]) * 1.1;
  spark(ctx, w, h, env, [env.colors.blue, env.colors.peach], peak);
};

export const drawHourly: DrawFn = (ctx, w, h, env) => {
  const d = env.hourly;
  if (d.length === 0) return;
  const C = env.colors;
  const vals = d.map((p) => p.value);
  const mx = Math.max(...vals);
  const mn = Math.min(...vals);
  const bw = w / d.length;
  ctx.font = `9px ${env.fontMono}`;
  ctx.textAlign = 'center';
  d.forEach((p, i) => {
    const bh = 8 + ((p.value - mn) / (mx - mn || 1)) * (h - 34);
    const x = i * bw + bw / 2;
    const g = ctx.createLinearGradient(0, h - 14 - bh, 0, h - 14);
    g.addColorStop(0, C.acc);
    g.addColorStop(1, `${C.acc}33`);
    ctx.fillStyle = g;
    ctx.fillRect(x - bw / 2 + 3, h - 14 - bh, bw - 6, bh);
    ctx.fillStyle = C.text;
    ctx.fillText(p.valueText, x, h - 14 - bh - 4);
    ctx.fillStyle = C.dim;
    ctx.fillText(p.label, x, h - 3);
  });
};
