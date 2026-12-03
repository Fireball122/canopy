import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_PROFILES, defaultProfiles, isBuiltinProfile, WIDGETS } from './catalog';
import { isRecord, readStored, writeStored } from './storage';
import type { ToastFn } from './toast';
import { type BoardItem, isWidgetId, isWidgetSize, type ProfileMap, type WidgetId } from './types';

function parseItems(raw: unknown): BoardItem[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<WidgetId>();
  const items: BoardItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || !isWidgetId(entry.id) || !isWidgetSize(entry.s)) continue;
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    items.push({ id: entry.id, s: entry.s });
  }
  return items;
}

const LAYOUT_VERSION = 2;

function loadProfiles(): ProfileMap {
  const base = defaultProfiles();
  const raw = readStored('profiles');
  if (!isRecord(raw)) return base;
  const loaded: ProfileMap = {};
  for (const [name, value] of Object.entries(raw)) {
    // `__proto__` would rebind the prototype of `loaded` instead of adding a profile.
    if (name.length === 0 || name.length > 18 || name === '__proto__') continue;
    const items = parseItems(value);
    if (items) loaded[name] = items;
  }
  // Built-in profiles were re-packed (FPS widget restored, no holes): replace the stale seeded
  // copies once. Custom profiles the user saved under their own names are never touched.
  const migrate = readStored('layoutv') !== LAYOUT_VERSION;
  for (const name of Object.keys(BUILTIN_PROFILES)) {
    if (migrate || !loaded[name]) loaded[name] = base[name];
  }
  if (migrate) writeStored('layoutv', LAYOUT_VERSION);
  return loaded;
}

function loadActive(profiles: ProfileMap): string {
  const raw = readStored('active');
  return typeof raw === 'string' && Object.hasOwn(profiles, raw) ? raw : 'Work';
}

export interface BoardState {
  profiles: ProfileMap;
  active: string;
  items: BoardItem[];
  /** Bumps whenever the whole board is replaced so cards cascade in. */
  staggerKey: number;
  reorder: (items: BoardItem[]) => void;
  setSize: (id: WidgetId, size: BoardItem['s']) => void;
  remove: (id: WidgetId) => void;
  add: (id: WidgetId) => void;
  switchProfile: (name: string, options?: { quiet?: boolean }) => void;
  cycleProfile: () => void;
  saveAs: (name: string) => void;
  deleteProfile: (name: string) => void;
  resetActive: () => void;
}

export function useBoardState(toast: ToastFn): BoardState {
  const [profiles, setProfiles] = useState<ProfileMap>(loadProfiles);
  const [active, setActive] = useState<string>(() => loadActive(profiles));
  const [staggerKey, setStaggerKey] = useState(0);
  const items = profiles[active] ?? [];

  const activeRef = useRef(active);
  activeRef.current = active;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;

  useEffect(() => {
    writeStored('profiles', profiles);
  }, [profiles]);

  useEffect(() => {
    writeStored('active', active);
  }, [active]);

  const setItems = useCallback((update: (list: BoardItem[]) => BoardItem[]) => {
    setProfiles((current) => {
      const name = activeRef.current;
      return { ...current, [name]: update(current[name] ?? []) };
    });
  }, []);

  const reorder = useCallback((next: BoardItem[]) => setItems(() => next), [setItems]);

  const setSize = useCallback(
    (id: WidgetId, size: BoardItem['s']) =>
      setItems((list) =>
        list.some((i) => i.id === id && i.s !== size)
          ? list.map((i) => (i.id === id ? { ...i, s: size } : i))
          : list,
      ),
    [setItems],
  );

  const remove = useCallback(
    (id: WidgetId) => {
      const list = itemsRef.current;
      const index = list.findIndex((i) => i.id === id);
      if (index < 0) return;
      const removed = list[index];
      setItems((current) => current.filter((i) => i.id !== id));
      toast(`${WIDGETS[id].name} removed`, {
        icon: 'trash',
        label: 'Undo',
        fn: () =>
          setItems((current) => {
            if (current.some((i) => i.id === id)) return current;
            const next = current.slice();
            next.splice(Math.min(index, next.length), 0, removed);
            return next;
          }),
      });
    },
    [setItems, toast],
  );

  const add = useCallback(
    (id: WidgetId) =>
      setItems((list) => (list.some((i) => i.id === id) ? list : [...list, { id, s: 'S' }])),
    [setItems],
  );

  const switchProfile = useCallback(
    (name: string, options: { quiet?: boolean } = {}) => {
      if (!profilesRef.current[name]) return;
      setActive(name);
      setStaggerKey((n) => n + 1);
      if (!options.quiet) toast(`Profile · ${name}`, { icon: 'layout' });
    },
    [toast],
  );

  const cycleProfile = useCallback(() => {
    const names = Object.keys(profilesRef.current);
    switchProfile(names[(names.indexOf(activeRef.current) + 1) % names.length]);
  }, [switchProfile]);

  const saveAs = useCallback(
    (raw: string) => {
      const current = profilesRef.current;
      let name = raw.trim() || `Custom ${Object.keys(current).length - 2}`;
      if (name.length > 18) name = name.slice(0, 18);
      if (isBuiltinProfile(name)) name = `${name} copy`.slice(0, 18);
      const snapshot = itemsRef.current.map((i) => ({ ...i }));
      setProfiles((p) => ({ ...p, [name]: snapshot }));
      setActive(name);
      toast(`Saved profile “${name}”`);
    },
    [toast],
  );

  const deleteProfile = useCallback(
    (name: string) => {
      if (isBuiltinProfile(name)) return;
      setProfiles((p) => {
        const { [name]: _gone, ...rest } = p;
        return rest;
      });
      if (activeRef.current === name) switchProfile('Work', { quiet: true });
      toast(`Deleted “${name}”`, { icon: 'trash' });
    },
    [switchProfile, toast],
  );

  const resetActive = useCallback(() => {
    const name = activeRef.current;
    const fallback = defaultProfiles()[name];
    if (!fallback) {
      toast('Custom profiles have no default', { icon: 'layout' });
      return;
    }
    setProfiles((p) => ({ ...p, [name]: fallback }));
    setStaggerKey((n) => n + 1);
    toast(`${name} reset to default`, { icon: 'refresh' });
  }, [toast]);

  return useMemo(
    () => ({
      profiles,
      active,
      items,
      staggerKey,
      reorder,
      setSize,
      remove,
      add,
      switchProfile,
      cycleProfile,
      saveAs,
      deleteProfile,
      resetActive,
    }),
    [
      profiles,
      active,
      items,
      staggerKey,
      reorder,
      setSize,
      remove,
      add,
      switchProfile,
      cycleProfile,
      saveAs,
      deleteProfile,
      resetActive,
    ],
  );
}
