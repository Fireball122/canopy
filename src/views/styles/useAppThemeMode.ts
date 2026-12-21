import { useEffect, useLayoutEffect, useRef } from 'react';
import { type CanopySettings, useSettings } from '../../context/SettingsContext';

type AppThemeMode = CanopySettings['themeMode'];

const SEEN_KEY_PREFIX = 'canopy_style_theme_seen_';

/**
 * Carries the app-wide Theme Mode into a style that keeps its own theme preference.
 *
 * The last mode a style has seen is stored, so a change made while another style was on screen is
 * applied when this one mounts. A theme picked inside the style itself stays in place until the
 * app-wide mode changes again.
 */
export function useAppThemeMode(styleId: string, apply: (mode: AppThemeMode) => void): void {
  const { settings } = useSettings();
  const mode = settings.themeMode;
  const applyRef = useRef(apply);
  useLayoutEffect(() => {
    applyRef.current = apply;
  });

  useEffect(() => {
    const key = SEEN_KEY_PREFIX + styleId;
    let seen: string | null = null;
    try {
      seen = window.localStorage.getItem(key);
      if (seen === mode) return;
      window.localStorage.setItem(key, mode);
    } catch (error) {
      console.warn(`[theme] could not track the theme mode for "${styleId}":`, error);
    }
    // First visit: every style starts dark, so only a light choice says anything new. Applying the
    // others would overwrite a palette the user already picked inside the style.
    if (seen === null && mode !== 'light') return;
    applyRef.current(mode);
  }, [styleId, mode]);
}

export function systemPrefersLight(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
}
