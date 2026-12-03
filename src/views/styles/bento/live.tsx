import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { StyleShellProps } from '../types';

/**
 * Fine-grained view of the shell props. The host re-renders the shell ~25x/s (spectrum, playhead),
 * so widgets subscribe to just the slice they draw instead of receiving props through React.
 * `set` wakes only subscribers whose selected slice changed (Object.is), so a spectrum tick never
 * re-renders a widget that draws the clock.
 */
type Select = (props: StyleShellProps) => unknown;

export interface LiveStore {
  get: () => StyleShellProps;
  set: (next: StyleShellProps) => void;
  subscribe: (listener: () => void, select: Select) => () => void;
}

interface Subscriber {
  listener: () => void;
  select: Select;
  last: unknown;
}

function createLiveStore(initial: StyleShellProps): LiveStore {
  let current = initial;
  const subscribers = new Set<Subscriber>();
  return {
    get: () => current,
    set: (next) => {
      current = next;
      for (const sub of subscribers) {
        const value = sub.select(next);
        if (Object.is(value, sub.last)) continue;
        sub.last = value;
        sub.listener();
      }
    },
    subscribe: (listener, select) => {
      const sub: Subscriber = { listener, select, last: select(current) };
      subscribers.add(sub);
      return () => {
        subscribers.delete(sub);
      };
    },
  };
}

const LiveContext = createContext<LiveStore | null>(null);

export function LiveProvider({ props, children }: { props: StyleShellProps; children: ReactNode }) {
  const [store] = useState(() => createLiveStore(props));
  useLayoutEffect(() => {
    store.set(props);
  }, [store, props]);
  return <LiveContext.Provider value={store}>{children}</LiveContext.Provider>;
}

export function useLiveStore(): LiveStore {
  const store = useContext(LiveContext);
  if (!store) {
    throw new Error('useLiveStore must be used inside <LiveProvider>');
  }
  return store;
}

/**
 * Subscribes to one slice of the shell props. `select` must return a referentially stable value.
 * The store is written in the provider's layout effect, so render reads go through
 * useSyncExternalStore (which re-renders synchronously on change before paint) and never through a
 * ref or a render-phase write.
 */
export function useLive<T>(select: (props: StyleShellProps) => T): T {
  const store = useLiveStore();
  const selectRef = useRef(select);
  useLayoutEffect(() => {
    selectRef.current = select;
  });
  const subscribe = useCallback(
    (listener: () => void) => store.subscribe(listener, (props) => selectRef.current(props)),
    [store],
  );
  return useSyncExternalStore(subscribe, () => select(store.get()));
}
