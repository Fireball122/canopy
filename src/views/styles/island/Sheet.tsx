import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useIsland } from './context';
import { Icon, type IconName } from './icons';

interface SheetProps {
  title: string;
  icon?: IconName;
  onClose: () => void;
  children: ReactNode;
  /** panel width in stage px */
  width?: number;
}

const FOCUSABLE = 'input, select, textarea, button:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Modal glass panel that slides over a scene. It registers as an overlay layer so Escape closes it
 * (instead of collapsing the island), traps Tab, and hands focus back to its opener.
 */
export const Sheet = ({ title, icon, onClose, children, width = 420 }: SheetProps) => {
  const { pushLayer, overlayRoot } = useIsland();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => pushLayer(() => closeRef.current()), [pushLayer]);

  useEffect(() => {
    const opener = document.activeElement;
    const panel = panelRef.current;
    const first =
      panel?.querySelector<HTMLElement>('[data-autofocus]') ??
      panel?.querySelector<HTMLElement>('input, select, textarea');
    first?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);

  const trapTab = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return;
    const items = [...(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const host = overlayRoot.current;
  if (!host) return null;
  return createPortal(
    <div
      className="sheet-wrap"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={panelRef}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width }}
        onKeyDown={trapTab}
      >
        <header className="sh-h">
          {icon && <Icon name={icon} size={15} />}
          <b>{title}</b>
          <button type="button" className="sh-x" aria-label={`Close ${title}`} onClick={onClose}>
            <Icon name="x" size={14} />
          </button>
        </header>
        <div className="sh-b">{children}</div>
      </section>
    </div>,
    host,
  );
};
