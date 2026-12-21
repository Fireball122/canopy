import type React from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { TabId } from '../context/SettingsContext';

export interface TabBarItem {
  id: TabId;
  label: string;
  icon: React.ReactNode;
}

export interface TabBarProps {
  tabs: TabBarItem[];
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
}

/** Header navigation: one highlight slides between tabs instead of blinking from one to the next. */
export const TabBar: React.FC<TabBarProps> = ({ tabs, activeTab, onSelect }) => {
  const navRef = useRef<HTMLElement | null>(null);
  const [marker, setMarker] = useState<{ left: number; width: number } | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: tabs and activeTab decide which button is measured.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const button = nav.querySelector<HTMLElement>('[aria-current="page"]');
      // The app picker opens a tab that may be hidden from the bar: nothing to highlight then.
      if (!button) {
        setMarker(null);
        return;
      }
      const left = button.offsetLeft;
      const width = button.offsetWidth;
      setMarker((prev) => (prev?.left === left && prev.width === width ? prev : { left, width }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [tabs, activeTab]);

  return (
    <nav
      ref={navRef}
      aria-label="Canopy tabs"
      className="canopy-tabs relative flex-1 min-w-0 mx-2 flex items-center p-1 rounded-full pointer-events-auto h-9"
    >
      {marker && (
        <span
          aria-hidden="true"
          className="canopy-tab-marker"
          style={{ width: marker.width, transform: `translateX(${marker.left}px)` }}
        />
      )}
      {tabs.map((tab, index) => {
        const active = activeTab === tab.id;
        const shortcut = index < 10 ? ` (Ctrl+${(index + 1) % 10})` : '';
        return (
          <button
            key={tab.id}
            type="button"
            aria-current={active ? 'page' : undefined}
            title={`${tab.label}${shortcut}`}
            onClick={() => onSelect(tab.id)}
            className="canopy-tab relative flex-auto min-w-0 h-[29px] flex items-center justify-center gap-1 px-1 rounded-full pointer-events-auto cursor-pointer"
          >
            <span className="canopy-tab-icon w-3.5 h-3.5 flex items-center justify-center shrink-0">
              {tab.icon}
            </span>
            <span className="truncate text-[11px] font-semibold tracking-tight leading-none">
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
