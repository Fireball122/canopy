const PREFIX = 'canopy.style.bento.';

/** Reads and JSON-parses a Bento preference. Returns null when absent or unreadable. */
export function readStored(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch (error) {
    console.warn(`[bento] could not read "${key}" from localStorage`, error);
    return null;
  }
}

/** Persists a Bento preference; failures (quota, private mode) are logged, never thrown. */
export function writeStored(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (error) {
    console.warn(`[bento] could not persist "${key}" to localStorage`, error);
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
