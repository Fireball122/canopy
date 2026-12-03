const PREFIX = 'canopy.style.tiling.';

export function loadStored<T>(key: string, fallback: T, validate: (v: unknown) => v is T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return validate(parsed) ? parsed : fallback;
  } catch (err) {
    console.warn(`[tiling] could not read "${key}" from localStorage`, err);
    return fallback;
  }
}

export function saveStored(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[tiling] could not persist "${key}" to localStorage`, err);
  }
}
