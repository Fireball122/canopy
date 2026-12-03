import { Check, Layers, Layout, Monitor, RotateCcw, Sparkles, Terminal } from 'lucide-react';
import type React from 'react';
import { useSettings } from '../../context/SettingsContext';
import type { UiStyleId } from './styleChoices';

interface StyleItem {
  id: UiStyleId;
  name: string;
  subtitle: string;
  description: string;
  highlights: string[];
  icon: React.ReactNode;
}

const STYLES: StyleItem[] = [
  {
    id: 'classic',
    name: 'Canopy Classic',
    subtitle: 'Frosted Glass 3-Column HUD',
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
          background: 'var(--theme-card, rgba(26, 38, 29, 0.78))',
          borderColor: 'var(--theme-border, rgba(116, 168, 108, 0.22))',
        }}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--theme-accent, #74a86c)' }} />
            <h3
              className="text-sm font-semibold tracking-wide"
              style={{ color: 'var(--theme-text, #f5efe6)' }}
            >
              Interface Styles & Layout Paradigms
            </h3>
          </div>
          <p className="text-xs" style={{ color: 'var(--theme-text-secondary, #9eb09a)' }}>
            Choose the layout that replaces the classic panel. The change applies immediately.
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
              className="text-[11px] px-2.5 py-1 rounded-full flex items-center gap-1 transition-[color,background-color,border-color,opacity,transform,box-shadow] hover:brightness-110 cursor-pointer"
              style={{
                background: 'var(--theme-surface-hover, rgba(255, 255, 255, 0.08))',
                border: '1px solid var(--theme-border, rgba(116, 168, 108, 0.22))',
                color: 'var(--theme-text-muted, #9eb09a)',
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
              className={`bento-card p-3.5 flex flex-col justify-between gap-3 transition-[color,background-color,border-color,opacity,transform,box-shadow] ${
                isActive ? 'ring-1' : ''
              }`}
              style={{
                background: isActive ? 'var(--theme-card, rgba(26, 38, 29, 0.85))' : 'transparent',
                borderColor: isActive
                  ? 'var(--theme-accent, #74a86c)'
                  : 'var(--theme-border, rgba(116, 168, 108, 0.22))',
              }}
            >
              <div className="flex flex-col gap-2">
                {/* Title */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className="p-1.5 rounded-lg flex items-center justify-center"
                      style={{ background: 'var(--theme-track, rgba(116, 168, 108, 0.12))' }}
                    >
                      {style.icon}
                    </div>
                    <div>
                      <h4
                        className="text-xs font-semibold flex items-center gap-1.5"
                        style={{ color: 'var(--theme-text, #f5efe6)' }}
                      >
                        {style.name}
                        {isActive && (
                          <span
                            className="text-[10px] uppercase tracking-wider font-mono px-1.5 py-0.5 rounded"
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
                      className="text-[10px] px-2 py-0.5 rounded"
                      style={{
                        background: 'var(--theme-track, rgba(116, 168, 108, 0.12))',
                        color: 'var(--theme-text-secondary, #9eb09a)',
                        border: '1px solid var(--theme-border, rgba(116, 168, 108, 0.22))',
                      }}
                    >
                      • {h}
                    </span>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div
                className="flex items-center justify-end gap-2 pt-2"
                style={{ borderTop: '1px solid var(--theme-border, rgba(116, 168, 108, 0.22))' }}
              >
                <button
                  type="button"
                  onClick={() => handleApplyStyle(style.id)}
                  disabled={isActive}
                  className={`text-[11px] font-medium px-3.5 py-1.5 rounded-md transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center gap-1.5 cursor-pointer ${
                    isActive ? 'cursor-default opacity-80' : 'hover:brightness-110 active:scale-95'
                  }`}
                  style={{
                    background: isActive
                      ? 'var(--theme-accent, #74a86c)'
                      : 'var(--theme-surface-hover, rgba(255, 255, 255, 0.08))',
                    color: isActive
                      ? 'var(--theme-on-accent, #111913)'
                      : 'var(--theme-text, #f5efe6)',
                    border: isActive
                      ? 'none'
                      : '1px solid var(--theme-border, rgba(116, 168, 108, 0.22))',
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
