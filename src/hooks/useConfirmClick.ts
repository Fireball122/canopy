import { useCallback, useRef } from 'react';

const CONFIRM_WINDOW_MS = 4000;

/**
 * Two-click confirmation for a destructive button. The returned function is false for the first
 * click on `key` (ask the user to click again) and true for a second one within four seconds.
 */
export function useConfirmClick(): (key: string) => boolean {
  const armed = useRef<{ key: string; at: number } | null>(null);
  return useCallback((key: string) => {
    const now = performance.now();
    if (armed.current?.key === key && now - armed.current.at <= CONFIRM_WINDOW_MS) {
      armed.current = null;
      return true;
    }
    armed.current = { key, at: now };
    return false;
  }, []);
}
