import { createElement, type ReactNode } from 'react';

type ShapeTag = 'path' | 'rect' | 'circle';
type Shape = readonly [ShapeTag, Readonly<Record<string, string | number>>];

/** Glyph set shared by every Bento surface (24x24 viewBox, 1.8 round strokes). */
const GLYPHS = {
  grid: [
    ['rect', { x: 3, y: 3, width: 7, height: 7, rx: 2 }],
    ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 2 }],
    ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 2 }],
    ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 2 }],
  ],
  music: [
    ['path', { d: 'M9 18V5l12-2v13' }],
    ['circle', { cx: 6, cy: 18, r: 3 }],
    ['circle', { cx: 18, cy: 16, r: 3 }],
  ],
  activity: [['path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }]],
  apps: [
    ['rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }],
    ['path', { d: 'M3 9h18M7 6.5h.01M10 6.5h.01' }],
  ],
  image: [
    ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 3 }],
    ['circle', { cx: 9, cy: 9, r: 1.5 }],
    ['path', { d: 'm21 15-5-5L5 21' }],
  ],
  cloudsun: [
    ['circle', { cx: 9, cy: 8, r: 3 }],
    ['path', { d: 'M9 2v1M3 8H2M4.6 3.6l.7.7M13.4 3.6l-.7.7' }],
    ['path', { d: 'M8 20h9a4 4 0 0 0 .5-8A5.5 5.5 0 0 0 7 13.5 3.3 3.3 0 0 0 8 20z' }],
  ],
  cloud: [['path', { d: 'M7 19h10a4.5 4.5 0 0 0 .6-9A6 6 0 0 0 6 11.5 3.8 3.8 0 0 0 7 19z' }]],
  rain: [
    [
      'path',
      {
        d: 'M7 15h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 8.5 3.5 3.5 0 0 0 7 15zM8 19l-1 2M12 19l-1 2M16 19l-1 2',
      },
    ],
  ],
  wifi: [
    ['path', { d: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0' }],
    ['path', { d: 'M12 20h.01' }],
  ],
  power: [['path', { d: 'M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0' }]],
  gear: [
    ['circle', { cx: 12, cy: 12, r: 3 }],
    [
      'path',
      {
        d: 'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
      },
    ],
  ],
  sliders: [
    ['path', { d: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0' }],
    ['circle', { cx: 16, cy: 6, r: 2 }],
    ['circle', { cx: 10, cy: 12, r: 2 }],
    ['circle', { cx: 18, cy: 18, r: 2 }],
  ],
  play: [
    [
      'path',
      {
        fill: 'currentColor',
        stroke: 'none',
        d: 'M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z',
      },
    ],
  ],
  pause: [
    [
      'rect',
      { fill: 'currentColor', stroke: 'none', x: 6, y: 4.5, width: 4.2, height: 15, rx: 1.4 },
    ],
    [
      'rect',
      { fill: 'currentColor', stroke: 'none', x: 13.8, y: 4.5, width: 4.2, height: 15, rx: 1.4 },
    ],
  ],
  prev: [
    [
      'path',
      {
        fill: 'currentColor',
        stroke: 'none',
        d: 'M19 5.5v13a.9.9 0 0 1-1.4.8L8.5 13a1.1 1.1 0 0 1 0-1.8l9.1-6.5A.9.9 0 0 1 19 5.5z',
      },
    ],
    [
      'rect',
      { fill: 'currentColor', stroke: 'none', x: 4.5, y: 5, width: 2.6, height: 14, rx: 1.2 },
    ],
  ],
  next: [
    [
      'path',
      {
        fill: 'currentColor',
        stroke: 'none',
        d: 'M5 5.5v13a.9.9 0 0 0 1.4.8l9.1-5.8a1.1 1.1 0 0 0 0-1.8L6.4 4.7A.9.9 0 0 0 5 5.5z',
      },
    ],
    [
      'rect',
      { fill: 'currentColor', stroke: 'none', x: 16.9, y: 5, width: 2.6, height: 14, rx: 1.2 },
    ],
  ],
  shuffle: [['path', { d: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5' }]],
  repeat: [
    ['path', { d: 'm17 2 4 4-4 4' }],
    ['path', { d: 'M3 11v-1a4 4 0 0 1 4-4h14' }],
    ['path', { d: 'm7 22-4-4 4-4' }],
    ['path', { d: 'M21 13v1a4 4 0 0 1-4 4H3' }],
  ],
  volume: [
    ['path', { d: 'M11 5 6 9H3v6h3l5 4z' }],
    ['path', { d: 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' }],
  ],
  mic: [
    ['rect', { x: 9, y: 2, width: 6, height: 12, rx: 3 }],
    ['path', { d: 'M5 11a7 7 0 0 0 14 0M12 18v4' }],
  ],
  cpu: [
    ['rect', { x: 5, y: 5, width: 14, height: 14, rx: 3 }],
    ['rect', { x: 9, y: 9, width: 6, height: 6, rx: 1 }],
    ['path', { d: 'M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3' }],
  ],
  monitor: [
    ['rect', { x: 2.5, y: 4, width: 19, height: 13, rx: 3 }],
    ['path', { d: 'M8 21h8M12 17v4' }],
  ],
  ram: [
    ['rect', { x: 2, y: 7, width: 20, height: 10, rx: 2 }],
    ['path', { d: 'M6 17v2M10 17v2M14 17v2M18 17v2M6 11h2M11 11h2M16 11h2' }],
  ],
  thermo: [['path', { d: 'M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z' }]],
  sun: [
    ['circle', { cx: 12, cy: 12, r: 4 }],
    [
      'path',
      {
        d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
      },
    ],
  ],
  moon: [['path', { d: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z' }]],
  belloff: [
    [
      'path',
      {
        d: 'M8.7 3A6 6 0 0 1 18 8c0 3 .6 5 1.5 6.5M6.3 6.3C6.1 6.8 6 7.4 6 8c0 7-3 9-3 9h14M10.3 21a2 2 0 0 0 3.4 0M2 2l20 20',
      },
    ],
  ],
  coffee: [
    [
      'path',
      { d: 'M17 8h1a4 4 0 0 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM6 1v3M10 1v3M14 1v3' },
    ],
  ],
  scissors: [
    ['circle', { cx: 6, cy: 6, r: 3 }],
    ['circle', { cx: 6, cy: 18, r: 3 }],
    ['path', { d: 'M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12' }],
  ],
  terminal: [['path', { d: 'm4 17 6-6-6-6M12 19h8' }]],
  folder: [
    ['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
  ],
  compass: [
    ['circle', { cx: 12, cy: 12, r: 9.5 }],
    ['path', { d: 'm16 8-2 6-6 2 2-6z' }],
  ],
  code: [['path', { d: 'm16 18 6-6-6-6M8 6l-6 6 6 6' }]],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  x: [['path', { d: 'M18 6 6 18M6 6l12 12' }]],
  pencil: [['path', { d: 'M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z' }]],
  check: [['path', { d: 'm5 12.5 4.5 4.5L19 7.5' }]],
  search: [
    ['circle', { cx: 11, cy: 11, r: 7 }],
    ['path', { d: 'm21 21-4.3-4.3' }],
  ],
  heart: [
    [
      'path',
      {
        d: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z',
      },
    ],
  ],
  calendar: [
    ['rect', { x: 3, y: 4, width: 18, height: 18, rx: 3 }],
    ['path', { d: 'M16 2v4M8 2v4M3 10h18' }],
  ],
  clock: [
    ['circle', { cx: 12, cy: 12, r: 9.5 }],
    ['path', { d: 'M12 6.5V12l3.5 2' }],
  ],
  clipboard: [
    ['rect', { x: 8, y: 2, width: 8, height: 4, rx: 1.5 }],
    ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' }],
  ],
  timer: [
    ['path', { d: 'M10 2h4M12 14l3-3' }],
    ['circle', { cx: 12, cy: 14, r: 8 }],
  ],
  globe: [
    ['circle', { cx: 12, cy: 12, r: 9.5 }],
    ['path', { d: 'M2.5 12h19M12 2.5a14 14 0 0 1 0 19 14 14 0 0 1 0-19z' }],
  ],
  down: [['path', { d: 'M12 5v14M6 13l6 6 6-6' }]],
  up: [['path', { d: 'M12 19V5M6 11l6-6 6 6' }]],
  gamepad: [
    ['path', { d: 'M6 12h4M8 10v4M15 13h.01M18 11h.01' }],
    [
      'path',
      {
        d: 'M17.3 5H6.7a4 4 0 0 0-3.9 3.2l-1.7 8a2.8 2.8 0 0 0 4.7 2.5L8 17h8l2.2 1.7a2.8 2.8 0 0 0 4.7-2.5l-1.7-8A4 4 0 0 0 17.3 5z',
      },
    ],
  ],
  headphones: [
    ['path', { d: 'M3 14v-2a9 9 0 0 1 18 0v2' }],
    [
      'path',
      {
        d: 'M21 15v3a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 1zM3 15v3a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 1z',
      },
    ],
  ],
  lock: [
    ['rect', { x: 4, y: 11, width: 16, height: 10, rx: 3 }],
    ['path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }],
  ],
  refresh: [
    [
      'path',
      { d: 'M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5' },
    ],
  ],
  bluetooth: [['path', { d: 'm7 7 10 10-5 5V2l5 5L7 17' }]],
  bolt: [['path', { d: 'M13 2 4 14h7l-1 8 9-12h-7z' }]],
  chev: [['path', { d: 'm6 9 6 6 6-6' }]],
  chevl: [['path', { d: 'm15 6-6 6 6 6' }]],
  chevr: [['path', { d: 'm9 6 6 6-6 6' }]],
  trash: [['path', { d: 'M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6' }]],
  ext: [
    ['path', { d: 'M14 4h6v6M20 4 10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5' }],
  ],
  calc: [
    ['rect', { x: 5, y: 2.5, width: 14, height: 19, rx: 3 }],
    ['path', { d: 'M8.5 7h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01' }],
  ],
  palette: [
    ['circle', { cx: 12, cy: 12, r: 9.5 }],
    ['circle', { cx: 7.5, cy: 11, r: 1 }],
    ['circle', { cx: 10.5, cy: 7, r: 1 }],
    ['circle', { cx: 15.5, cy: 8, r: 1 }],
  ],
  wrench: [
    [
      'path',
      {
        d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
      },
    ],
  ],
  file: [
    [
      'path',
      { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5' },
    ],
  ],
  star: [
    ['path', { d: 'm12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z' }],
  ],
  hdd: [
    ['rect', { x: 2.5, y: 12, width: 19, height: 8, rx: 3 }],
    ['path', { d: 'M2.5 12 5.5 5h13l3 7M6.5 16h.01M10 16h.01' }],
  ],
  layout: [
    ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 3 }],
    ['path', { d: 'M3 9h18M9 21V9' }],
  ],
  wind: [['path', { d: 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7' }]],
  drop: [['path', { d: 'M12 2.5s7 7 7 12a7 7 0 0 1-14 0c0-5 7-12 7-12z' }]],
  mute: [['path', { d: 'M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6' }]],
  logout: [['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9' }]],
  pin: [['path', { d: 'M12 17v5M9 3h6l-1 7 3 3v2H7v-2l3-3z' }]],
  copy: [
    ['rect', { x: 8, y: 8, width: 13, height: 13, rx: 3 }],
    ['path', { d: 'M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3' }],
  ],
  grip: [['path', { d: 'M21 15l-6 6M21 9 9 21' }]],
  command: [
    ['path', { d: 'M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z' }],
  ],
  link: [
    [
      'path',
      {
        d: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
      },
    ],
  ],
  hash: [['path', { d: 'M4 9h16M4 15h16M10 3 8 21M16 3l-2 18' }]],
  'mic-off': [
    [
      'path',
      {
        d: 'M2 2l20 20M9 9v2a3 3 0 0 0 5 2.2M15 9.3V5a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.3M19 11a7 7 0 0 1-.5 2.6M12 18v4',
      },
    ],
  ],
  eye: [
    ['path', { d: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z' }],
    ['circle', { cx: 12, cy: 12, r: 3 }],
  ],
  'eye-off': [
    [
      'path',
      {
        d: 'M2 2l20 20M10.6 6.1A10 10 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 7.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4.4-1',
      },
    ],
  ],
  send: [['path', { d: 'M22 2 11 13M22 2l-7 20-4-9-9-4z' }]],
  cast: [
    [
      'path',
      {
        d: 'M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6M2 12a9 9 0 0 1 8 8M2 16a5 5 0 0 1 4 4M2 20h.01',
      },
    ],
  ],
  plug: [['path', { d: 'M12 22v-5M9 8V2M15 8V2M18 8v5a6 6 0 0 1-12 0V8z' }]],
} as const satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof GLYPHS;

interface IconProps {
  name: IconName;
  className?: string;
}

export function Icon({ name, className }: IconProps): ReactNode {
  const shapes: readonly Shape[] = GLYPHS[name];
  return (
    <svg className={className ? `i ${className}` : 'i'} viewBox="0 0 24 24" aria-hidden="true">
      {shapes.map(([tag, attrs], index) => createElement(tag, { key: index, ...attrs }))}
    </svg>
  );
}
