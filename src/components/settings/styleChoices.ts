/** Single source of truth for the UI style (layout paradigm) ids. */
export const UI_STYLE_IDS = ['classic', 'island', 'tiling', 'aurora', 'bento'] as const;

export type UiStyleId = (typeof UI_STYLE_IDS)[number];

export interface UiStyleMeta {
  name: string;
  shortName: string;
  blurb: string;
  /** Works in full, but may change or break: kept out of the way and labelled wherever it is listed. */
  underDevelopment: boolean;
}

export const UNDER_DEVELOPMENT_LABEL = 'Under development';
export const UNDER_DEVELOPMENT_NOTE = 'Fully usable, no promises: these may change or break.';

/** Canonical names and descriptions shared by every style picker across Canopy. */
export const UI_STYLE_META: Readonly<Record<UiStyleId, UiStyleMeta>> = {
  classic: {
    name: 'Canopy Classic',
    shortName: 'Classic',
    blurb: 'Frosted three-column HUD',
    underDevelopment: false,
  },
  island: {
    name: 'Dynamic Island',
    shortName: 'Island',
    blurb: 'Morphing pill with magnifying dock',
    underDevelopment: true,
  },
  tiling: {
    name: 'Tiling Shell',
    shortName: 'Tiling',
    blurb: 'Keyboard-first tiled panes',
    underDevelopment: true,
  },
  aurora: {
    name: 'Aurora Glass',
    shortName: 'Aurora',
    blurb: 'Album-art mesh glass & lyrics',
    underDevelopment: true,
  },
  bento: {
    name: 'Bento Board',
    shortName: 'Bento',
    blurb: 'Draggable widget grid & profiles',
    underDevelopment: true,
  },
};

/** Badge for a style picker entry. */
export function styleBadge(id: UiStyleId, active: boolean): string {
  if (active) return 'Active';
  return UI_STYLE_META[id].underDevelopment ? UNDER_DEVELOPMENT_LABEL : 'Switch';
}

export function isUiStyleId(value: unknown): value is UiStyleId {
  return typeof value === 'string' && (UI_STYLE_IDS as readonly string[]).includes(value);
}
