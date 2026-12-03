import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export type ClipKind = 'cmd' | 'url' | 'text' | 'ip' | 'color';

export interface ClipItem {
  kind: ClipKind;
  value: string;
}

export interface ClipboardHistory {
  items: ClipItem[];
  copy: (item: ClipItem) => Promise<boolean>;
}

export const ClipContext = createContext<ClipboardHistory | null>(null);

export function useClipboardHistory(): ClipboardHistory {
  const history = useContext(ClipContext);
  if (!history) {
    throw new Error('useClipboardHistory must be used inside <ClipContext.Provider>');
  }
  return history;
}

const MAX_ITEMS = 24;

function classify(value: string): ClipKind {
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) return 'color';
  if (/^https?:\/\//i.test(value)) return 'url';
  if (/^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?$/.test(value)) return 'ip';
  if (
    /^(?:git|npm|npx|pnpm|yarn|cd|ls|dir|python|pip|docker|winget|dotnet|cargo|node|bun|curl|ssh)\b/i.test(
      value,
    )
  )
    return 'cmd';
  return 'text';
}

/**
 * Session clipboard history. Entries are kept in memory only (never persisted — clipboards carry
 * secrets): text copied inside the panel, plus whatever the OS clipboard holds each time the
 * panel regains focus.
 */
export function useClipboardState(active: boolean): ClipboardHistory {
  const [items, setItems] = useState<ClipItem[]>([]);
  const warned = useRef(false);

  const remember = useCallback((raw: string) => {
    const value = raw.trim().replace(/\s+/g, ' ').slice(0, 160);
    if (!value) return;
    setItems((list) => {
      if (list[0]?.value === value) return list;
      const rest = list.filter((i) => i.value !== value);
      return [{ kind: classify(value), value }, ...rest].slice(0, MAX_ITEMS);
    });
  }, []);

  const capture = useCallback(async () => {
    try {
      remember(await navigator.clipboard.readText());
    } catch (error) {
      if (!warned.current) {
        warned.current = true;
        console.warn('[bento] clipboard history cannot read the system clipboard', error);
      }
    }
  }, [remember]);

  useEffect(() => {
    if (!active) return;
    void capture();
    const onFocus = () => void capture();
    const onCopy = () => {
      const selected = window.getSelection()?.toString() ?? '';
      if (selected) remember(selected);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('copy', onCopy);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('copy', onCopy);
    };
  }, [active, capture, remember]);

  const copy = useCallback(async (item: ClipItem) => {
    try {
      await navigator.clipboard.writeText(item.value);
      return true;
    } catch (error) {
      console.warn('[bento] could not write to the clipboard', error);
      return false;
    }
  }, []);

  return useMemo(() => ({ items, copy }), [items, copy]);
}
