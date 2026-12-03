import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import type { StyleShellProps } from '../types';

/**
 * Fine-grained view of the shell props. The host re-renders the shell ~25x/s (spectrum, playhead),
 * so widgets subscribe to just the slice they draw instead of receiving props through React.
 */
export interface LiveStore {
  get: () => StyleShellProps;
  set: (next: StyleShellProps) => void;
  subscribe: (listener: () => void) => () => void;
}

function createLiveStore(initial: StyleShellProps): LiveStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next) => {
      current = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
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

/** Subscribes to one slice of the shell props. `select` must return a referentially stable value. */
export function useLive<T>(select: (props: StyleShellProps) => T): T {
  const store = useLiveStore();
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
