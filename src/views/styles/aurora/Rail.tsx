import type React from 'react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Ic, type IconName } from './icons';
import type { TabId } from './shared';

export const TABS: ReadonlyArray<{ id: TabId; label: string; icon: IconName }> = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'media', label: 'Media', icon: 'music' },
  { id: 'performance', label: 'Performance', icon: 'activity' },
  { id: 'apps', label: 'Apps', icon: 'window' },
  { id: 'wallpaper', label: 'Wallpaper', icon: 'image' },
  { id: 'weather', label: 'Weather', icon: 'cloudsun' },
  { id: 'connect', label: 'Connect', icon: 'wifi' },
  { id: 'power', label: 'Power', icon: 'power' },
  { id: 'terminal', label: 'Terminal', icon: 'terminal' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
];

interface RailProps {
  tab: TabId;
  hidden: ReadonlySet<TabId>;
  dark: boolean;
  onTab: (tab: TabId) => void;
  onTheme: () => void;
  onLogo: () => void;
}

export const Rail: React.FC<RailProps> = ({ tab, hidden, dark, onTab, onTheme, onLogo }) => {
  const railRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const buttons = useRef(new Map<TabId, HTMLButtonElement>());
  const [wiggle, setWiggle] = useState(false);

  const place = useCallback(() => {
    const btn = buttons.current.get(tab);
    const pill = pillRef.current;
    if (!btn || !pill) return;
    const host = btn.parentElement;
    const hostTop = host instanceof HTMLElement ? host.offsetTop : 0;
    pill.style.transform = `translate(0,${hostTop + btn.offsetTop - 1}px)`;
  }, [tab]);

  // Re-measure when the tab changes, tabs are hidden/shown, or the rail is resized.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `hidden` changes the button layout
  useLayoutEffect(() => {
    place();
    const rail = railRef.current;
    if (!rail) return undefined;
    const ro = new ResizeObserver(place);
    ro.observe(rail);
    return () => ro.disconnect();
  }, [place, hidden]);

  const renderTab = (t: (typeof TABS)[number], n: number, key = String(n + 1)) =>
    hidden.has(t.id) ? null : (
      <button
        key={t.id}
        type="button"
        ref={(el) => {
          if (el) buttons.current.set(t.id, el);
          else buttons.current.delete(t.id);
        }}
        className={`au-rbtn${tab === t.id ? ' on' : ''}`}
        data-tip={t.label}
        data-key={key}
        aria-label={t.label}
        aria-current={tab === t.id ? 'page' : undefined}
        onClick={() => onTab(t.id)}
      >
        <Ic n={t.icon} />
      </button>
    );

  return (
    <nav className="au-rail" ref={railRef} aria-label="Sections">
      <button
        type="button"
        className={`au-logo${wiggle ? ' wig' : ''}`}
        title="Capi"
        aria-label="Capi"
        onClick={() => {
          setWiggle(false);
          requestAnimationFrame(() => setWiggle(true));
          onLogo();
        }}
        onAnimationEnd={() => setWiggle(false)}
      >
        <img src="/logo.jpg" alt="" />
      </button>
      <div className="au-rail-mid">{TABS.slice(0, -1).map((t, n) => renderTab(t, n))}</div>
      <div className="au-rail-end">
        <button
          type="button"
          className="au-rbtn"
          data-tip="Theme"
          data-key="T"
          aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={onTheme}
        >
          <Ic n={dark ? 'moon' : 'sun'} />
        </button>
        {renderTab(TABS[TABS.length - 1], TABS.length - 1, '0')}
      </div>
      <span className="au-rail-pill" ref={pillRef} />
    </nav>
  );
};
