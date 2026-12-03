import { Check, Layers, Layout, Monitor, RotateCcw, Sparkles, Terminal } from 'lucide-react';
import type React from 'react';
import { useSettings } from '../../context/SettingsContext';

export type UiStyleId = 'classic' | 'island' | 'tiling' | 'aurora' | 'bento';

interface StyleItem {
  id: UiStyleId;
  name: string;
  subtitle: string;
  badge: string;
  description: string;
  highlights: string[];
  icon: React.ReactNode;
}

const STYLES: StyleItem[] = [
  {
    id: 'classic',
    name: 'Canopy Classic',
    subtitle: 'Frosted Glass 3-Column HUD',
    badge: 'Production Default',
    description:
      'The original top-edge slide-down panel with three bento columns (weather & time, calendar & quick launch, now-playing & audio spectrum), vertical volume/mic sliders, and top segmented navigation tabs.',
    highlights: [
      'Zero idle CPU deep sleep',
      '40-band WASAPI spectrum',
      'SMTC synchronized lyrics',
      'Adaptive wallpaper glass',
    ],
    icon: <Monitor className="w-4 h-4 text-[#74a86c]" />,
  },
  {
    id: 'island',
    name: 'Dynamic Island',
    subtitle: 'Physics-Spring Morphing Pill',
    badge: 'Redesign 01',
    description:
      'Starts as a compact 280px top pill displaying live media, audio spectrum, clock, and hardware dot. Expands via physics spring into an 850×430 HUD with a macOS-style magnifying dock, scene transitions, and notification droplets.',
    highlights: [
      'Pill-to-panel spring morph',
      'macOS dock magnification',
      'Interactive notification droplets',
      'Single-focus scene navigation',
    ],
    icon: <Layers className="w-4 h-4 text-[#8b7bff]" />,
  },
  {
    id: 'tiling',
    name: 'Tiling Shell',
    subtitle: 'Hyprland / Caelestia Aesthetic',
    badge: 'Redesign 02',
    description:
      'Dense, keyboard-first tiled window aesthetic inspired by Linux ricing. 1px crisp bordered panes, numbered workspaces 1-9 with occupancy dots, vim-key navigation (hjkl), pane zoom/swap, and 4 color schemes.',
    highlights: [
      'Vim-style status line & hjkl focus',
      'Numbered workspaces 1-9',
      'Pane zoom (Enter) & swap',
      'Catppuccin color schemes',
    ],
    icon: <Terminal className="w-4 h-4 text-[#a6e3a1]" />,
  },
  {
    id: 'aurora',
    name: 'Aurora Glass',
    subtitle: 'Editorial Album-Art Glass',
    badge: 'Redesign 03',
    description:
      'Editorial typography with oversized light numerals and generous negative space. A dynamic mesh-gradient background extracts palette colors from the active album art. Features circular cover art, glowing radial spectrum, and lyrics.',
    highlights: [
      'Real-time album palette crossfade',
      'Mesh-gradient aurora canvas',
      'Left vertical navigation rail',
      'Full-height scrolling lyrics',
    ],
    icon: <Sparkles className="w-4 h-4 text-[#e07a5f]" />,
  },
  {
    id: 'bento',
    name: 'Bento Board',
    subtitle: 'Composable 12-Column Widget Grid',
    badge: 'Redesign 04',
    description:
      'Customizable 12-column snapped widget board. Drag to reorder with live FLIP reflow animation, resize cards between S/M/L, and switch between saved profiles (Work, Gaming with GPU stats & Discord volume, Chill).',
    highlights: [
      'Drag-and-drop widget layout',
      'Profile manager (Work / Gaming / Chill)',
      'Gaming profile with CPU / GPU telemetry',
      'Interactive layout edit mode',
    ],
    icon: <Layout className="w-4 h-4 text-[#38bdf8]" />,
  },
];

export const StylesSection: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const currentStyle: UiStyleId = settings.uiStyle ?? 'classic';

  const handleApplyStyle = (id: UiStyleId) => {
    updateSettings({ uiStyle: id });
  };

  return (
    <div className="w-full flex flex-col gap-4">
      {/* Header Banner */}
      <div
        className="bento-card p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
        style={{
          background: 'var(--theme-card, rgba(255, 255, 255, 0.04))',
          borderColor: 'var(--theme-border, rgba(255, 255, 255, 0.08))',
        }}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--theme-accent, #74a86c)' }} />
            <h3 className="text-sm font-semibold text-white tracking-wide">
              Interface Styles & Layout Paradigms
            </h3>
          </div>
          <p className="text-xs" style={{ color: 'var(--theme-text-secondary, #9eb09a)' }}>
            All 4 redesigned styles are natively coded in React and run with your live Windows
            hardware metrics, media sessions, and theme tokens. Switch instantly to test.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="text-[11px] px-2.5 py-1 rounded-full font-mono flex items-center gap-1.5"
            style={{
              background: 'var(--theme-accent-soft, rgba(116, 168, 108, 0.18))',
              color: 'var(--theme-accent, #74a86c)',
              border: '1px solid var(--theme-border, rgba(116, 168, 108, 0.22))',
            }}
          >
            <Check className="w-3 h-3" />
            Active:{' '}
            <strong className="font-semibold">
              {STYLES.find((s) => s.id === currentStyle)?.name ?? 'Canopy Classic'}
            </strong>
          </span>

          {currentStyle !== 'classic' && (
            <button
              type="button"
              onClick={() => handleApplyStyle('classic')}
              className="text-[11px] px-2.5 py-1 rounded-full flex items-center gap-1 transition-all text-white/70 hover:text-white cursor-pointer"
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
              }}
              title="Reset to Canopy Classic"
            >
              <RotateCcw className="w-3 h-3" />
              Reset to Classic
            </button>
          )}
        </div>
      </div>

      {/* Style Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {STYLES.map((style) => {
          const isActive = currentStyle === style.id;

          return (
            <div
              key={style.id}
              className={`bento-card p-3.5 flex flex-col justify-between gap-3 transition-all ${
                isActive ? 'ring-1' : 'hover:border-white/20'
              }`}
              style={{
                background: isActive
                  ? 'var(--theme-card, rgba(26, 38, 29, 0.85))'
                  : 'rgba(255, 255, 255, 0.02)',
                borderColor: isActive
                  ? 'var(--theme-accent, #74a86c)'
                  : 'var(--theme-border, rgba(255, 255, 255, 0.08))',
              }}
            >
              <div className="flex flex-col gap-2">
                {/* Title & Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className="p-1.5 rounded-lg flex items-center justify-center"
                      style={{ background: 'rgba(255, 255, 255, 0.05)' }}
                    >
                      {style.icon}
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
                        {style.name}
                        {isActive && (
                          <span
                            className="text-[9px] uppercase tracking-wider font-mono px-1.5 py-0.5 rounded"
                            style={{
                              background: 'var(--theme-accent, #74a86c)',
                              color: 'var(--theme-on-accent, #111913)',
                            }}
                          >
                            Active
                          </span>
                        )}
                      </h4>
                      <span
                        className="text-[10px]"
                        style={{ color: 'var(--theme-text-secondary, #9eb09a)' }}
                      >
                        {style.subtitle}
                      </span>
                    </div>
                  </div>

                  <span
                    className="text-[10px] font-mono px-2 py-0.5 rounded-full"
                    style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      color: 'var(--theme-text-secondary, #9eb09a)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                    }}
                  >
                    {style.badge}
                  </span>
                </div>

                {/* Description */}
                <p
                  className="text-[11px] leading-relaxed"
                  style={{ color: 'var(--theme-text-secondary, #9eb09a)' }}
                >
                  {style.description}
                </p>

                {/* Highlights */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {style.highlights.map((h) => (
                    <span
                      key={h}
                      className="text-[9.5px] px-2 py-0.5 rounded"
                      style={{
                        background: 'rgba(255, 255, 255, 0.03)',
                        color: 'rgba(255, 255, 255, 0.7)',
                        border: '1px solid rgba(255, 255, 255, 0.06)',
                      }}
                    >
                      • {h}
                    </span>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div
                className="flex items-center justify-between gap-2 pt-2"
                style={{ borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}
              >
                <span className="text-[10px] text-white/40 font-mono">Native React Component</span>

                <button
                  type="button"
                  onClick={() => handleApplyStyle(style.id)}
                  disabled={isActive}
                  className={`text-[11px] font-medium px-3.5 py-1.5 rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                    isActive ? 'cursor-default opacity-80' : 'hover:brightness-110 active:scale-95'
                  }`}
                  style={{
                    background: isActive
                      ? 'var(--theme-accent, #74a86c)'
                      : 'rgba(255, 255, 255, 0.08)',
                    color: isActive ? 'var(--theme-on-accent, #111913)' : '#ffffff',
                    border: isActive ? 'none' : '1px solid rgba(255, 255, 255, 0.14)',
                  }}
                >
                  {isActive ? (
                    <>
                      <Check className="w-3 h-3" />
                      Active Shell
                    </>
                  ) : (
                    <>Switch to {style.name}</>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
