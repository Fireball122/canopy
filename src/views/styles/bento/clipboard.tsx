import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type ClipKind = 'cmd' | 'url' | 'text' | 'ip' | 'color';

export interface ClipItem {
  kind: ClipKind;
  value: string;
}

export interface ClipboardHistory {
  items: ClipItem[];
  copy: (item: ClipItem) => Promise<boolean>;
  /** Reads the OS clipboard once; only ever called from an explicit user action. */
  paste: () => Promise<boolean>;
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

/** A single long token mixing letters, digits and symbols is most likely a password or API key. */
function looksSecret(value: string): boolean {
  if (value.length < 16 || /\s/.test(value) || classify(value) !== 'text') return false;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
  return classes >= 3;
}

/**
 * Session clipboard history. Entries are kept in memory only (never persisted — clipboards carry
 * secrets): text selected and copied inside the panel, plus whatever the user pastes in on
 * request. The OS clipboard is never read in the background; secret-looking values are skipped.
 */
export function useClipboardState(active: boolean): ClipboardHistory {
  const [items, setItems] = useState<ClipItem[]>([]);

  const remember = useCallback((raw: string) => {
    const value = raw.trim().replace(/\s+/g, ' ').slice(0, 160);
    if (!value || looksSecret(value)) return;
    setItems((list) => {
      if (list[0]?.value === value) return list;
      const rest = list.filter((i) => i.value !== value);
      return [{ kind: classify(value), value }, ...rest].slice(0, MAX_ITEMS);
    });
  }, []);

  const paste = useCallback(async () => {
    try {
      remember(await navigator.clipboard.readText());
      return true;
    } catch (error) {
      console.warn('[bento] could not read the system clipboard', error);
      return false;
    }
  }, [remember]);

  useEffect(() => {
    if (!active) return;
    const onCopy = () => {
      const selected = window.getSelection()?.toString() ?? '';
      if (selected) remember(selected);
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [active, remember]);

  const copy = useCallback(async (item: ClipItem) => {
    try {
      await navigator.clipboard.writeText(item.value);
      return true;
    } catch (error) {
      console.warn('[bento] could not write to the clipboard', error);
      return false;
    }
  }, []);

  return useMemo(() => ({ items, copy, paste }), [items, copy, paste]);
}
