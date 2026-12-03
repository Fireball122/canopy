import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

const media: MediaQueryList | null =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(QUERY)
    : null;

function subscribe(onChange: () => void): () => void {
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}

const snapshot = (): boolean => media?.matches ?? false;
const serverSnapshot = (): boolean => false;

/** True while the OS asks for reduced motion; re-renders when the preference flips. */
export function useOsReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** Shell animations run only when the app setting allows them and the OS does not object. */
export function useMotionEnabled(animationsEnabled: boolean): boolean {
  const reduced = useOsReducedMotion();
  return animationsEnabled && !reduced;
}
