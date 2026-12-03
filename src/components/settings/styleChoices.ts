/** Single source of truth for the UI style (layout paradigm) ids. */
export const UI_STYLE_IDS = ['classic', 'island', 'tiling', 'aurora', 'bento'] as const;

export type UiStyleId = (typeof UI_STYLE_IDS)[number];

export function isUiStyleId(value: unknown): value is UiStyleId {
  return typeof value === 'string' && (UI_STYLE_IDS as readonly string[]).includes(value);
}
