import { useEffect } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { applyThemeModeFallback } from '../../services/palette';

/**
 * Shells that own their light/dark choice (Bento, Tiling) can disagree with the app-wide Theme Mode.
 * The embedded classic Settings reads the app-wide `--theme-*` tokens and `html[data-theme]`, so a
 * dark shell under a light app theme (or the reverse) would draw dark text on a dark panel. While such
 * a shell is mounted, keep the document tokens in the same lightness as the shell, and put the app's
 * own theme back when it unmounts.
 */
export function useThemeLightnessLock(shellIsLight: boolean): void {
  const { settings } = useSettings();
  const { themeMode, glassOpacity, glassBlurStrength, customAccentColor, trueOledMode } = settings;

  useEffect(() => {
    const root = document.documentElement;
    const want = shellIsLight ? 'light' : 'dark';
    let overridden = false;

    const enforce = () => {
      if (root.dataset.theme === want) return;
      overridden = true;
      applyThemeModeFallback(
        want,
        glassOpacity,
        glassBlurStrength,
        customAccentColor,
        trueOledMode,
      );
    };

    enforce();
    // The app re-applies its theme on settings and wallpaper changes; correct it each time.
    const observer = new MutationObserver(enforce);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    return () => {
      observer.disconnect();
      if (!overridden) return;
      const mode = themeMode === 'adaptive' ? 'canopy' : themeMode;
      applyThemeModeFallback(
        mode,
        glassOpacity,
        glassBlurStrength,
        customAccentColor,
        trueOledMode,
      );
    };
  }, [shellIsLight, themeMode, glassOpacity, glassBlurStrength, customAccentColor, trueOledMode]);
}
