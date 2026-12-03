import type { CssVars } from './model';

interface SpringCurve {
  easing: string;
  seconds: number;
}

/** CSS `linear()` easing sampled from a damped spring (zeta = damping ratio, w0 = natural freq). */
function springCurve(zeta: number, w0: number): SpringCurve {
  const wd = w0 * Math.sqrt(1 - zeta * zeta);
  const a = zeta * w0;
  const seconds = Math.min(1.4, Math.log(1 / 0.002) / a);
  const n = 44;
  const points: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (seconds * i) / n;
    const x = 1 - Math.exp(-a * t) * (Math.cos(wd * t) + (a / wd) * Math.sin(wd * t));
    points.push(`${(i === n ? 1 : x).toFixed(4)} ${((i / n) * 100).toFixed(1)}%`);
  }
  return { easing: `linear(${points.join(',')})`, seconds };
}

function buildSpringVars(): CssVars {
  if (typeof CSS === 'undefined' || !CSS.supports('transition-timing-function', 'linear(0,1)')) {
    return {};
  }
  const open = springCurve(0.55, 15);
  const drop = springCurve(0.5, 17);
  const close = springCurve(0.78, 18);
  return {
    '--spring-open': open.easing,
    '--dur-open': `${open.seconds.toFixed(2)}s`,
    '--spring-drop': drop.easing,
    '--dur-drop': `${drop.seconds.toFixed(2)}s`,
    '--spring-close': close.easing,
    '--dur-close': `${close.seconds.toFixed(2)}s`,
  };
}

/** Spring easings for the morph transitions (computed once; falls back to CSS cubic-beziers). */
export const SPRING_VARS: CssVars = buildSpringVars();
