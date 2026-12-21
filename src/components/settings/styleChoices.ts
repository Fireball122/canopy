/** Single source of truth for the UI style (layout paradigm) ids. */
export const UI_STYLE_IDS = ['classic', 'island', 'tiling', 'aurora', 'bento'] as const;

export type UiStyleId = (typeof UI_STYLE_IDS)[number];

export interface UiStyleMeta {
  name: string;
  shortName: string;
  blurb: string;
}

/** Canonical names and descriptions shared by every style picker across Canopy. */
export const UI_STYLE_META: Readonly<Record<UiStyleId, UiStyleMeta>> = {
  classic: {
    name: 'Canopy Classic',
    shortName: 'Classic',
    blurb: 'Frosted three-column HUD',
  },
  island: {
    name: 'Dynamic Island',
    shortName: 'Island',
    blurb: 'Morphing pill with magnifying dock',
  },
  tiling: {
    name: 'Tiling Shell',
    shortName: 'Tiling',
    blurb: 'Keyboard-first tiled panes',
  },
  aurora: {
    name: 'Aurora Glass',
    shortName: 'Aurora',
    blurb: 'Album-art mesh glass & lyrics',
  },
  bento: {
    name: 'Bento Board',
    shortName: 'Bento',
    blurb: 'Draggable widget grid & profiles',
  },
};

export function isUiStyleId(value: unknown): value is UiStyleId {
  return typeof value === 'string' && (UI_STYLE_IDS as readonly string[]).includes(value);
}
