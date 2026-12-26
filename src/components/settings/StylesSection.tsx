import {
  Check,
  ChevronDown,
  FlaskConical,
  Layers,
  Layout,
  Monitor,
  RotateCcw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type React from 'react';
import { useId, useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import {
  UI_STYLE_META,
  type UiStyleId,
  UNDER_DEVELOPMENT_LABEL,
  UNDER_DEVELOPMENT_NOTE,
} from './styleChoices';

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

const [CLASSIC_STYLE] = STYLES;
const UNDER_DEVELOPMENT_STYLES = STYLES.filter((s) => UI_STYLE_META[s.id].underDevelopment);

const StyleRow: React.FC<{
  style: StyleItem;
  isActive: boolean;
  onApply: (id: UiStyleId) => void;
}> = ({ style, isActive, onApply }) => (
  <button
    type="button"
    onClick={() => onApply(style.id)}
    aria-pressed={isActive}
    className="bento-card px-3 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer hover:bg-[var(--theme-surface-hover)]"
    style={{
      background: isActive ? 'var(--theme-card)' : 'var(--theme-track)',
      borderColor: isActive ? 'var(--theme-accent)' : 'var(--theme-border)',
    }}
  >
    <div className="flex items-center gap-2.5 min-w-0">
      <div
        className="p-1.5 rounded-lg shrink-0 flex items-center justify-center"
        style={{ background: 'var(--theme-card)' }}
      >
        {style.icon}
      </div>
      <div className="min-w-0">
        <div
          className="text-xs font-semibold flex items-center gap-2"
          style={{ color: 'var(--theme-text-primary)' }}
        >
          <span>{style.name}</span>
          <span
            className="text-[11px] font-normal truncate"
            style={{ color: 'var(--theme-text-secondary)' }}
          >
            {style.subtitle}
          </span>
        </div>
        <div
          className="text-[11px] truncate mt-0.5"
          style={{ color: 'var(--theme-text-secondary)' }}
        >
          {style.highlights.slice(0, 3).join(' · ')}
        </div>
      </div>
    </div>
    <span
      className="text-[11px] font-mono px-2 py-0.5 rounded-full shrink-0 border"
      style={
        isActive
          ? {
              background: 'var(--theme-accent)',
              color: 'var(--theme-on-accent, #111913)',
              borderColor: 'var(--theme-accent)',
            }
          : {
              background: 'transparent',
              color: 'var(--theme-text-secondary)',
              borderColor: 'var(--theme-border)',
            }
      }
    >
      {isActive ? 'Active' : 'Use'}
    </span>
  </button>
);

export const StylesSection: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const currentStyle: UiStyleId = settings.uiStyle ?? 'classic';

  const groupId = useId();
  // Closed by default, but never hide the style that is on screen right now.
  const [showUnderDevelopment, setShowUnderDevelopment] = useState<boolean>(
    UI_STYLE_META[currentStyle].underDevelopment,
  );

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
            Canopy Classic is the main layout. Changes apply immediately.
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

      <StyleRow
        style={CLASSIC_STYLE}
        isActive={currentStyle === 'classic'}
        onApply={handleApplyStyle}
      />

      {/* Everything else stays available, one click away */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-expanded={showUnderDevelopment}
          aria-controls={groupId}
          onClick={() => setShowUnderDevelopment((prev) => !prev)}
          className="px-3 py-2 rounded-xl border border-dashed flex items-center justify-between gap-3 text-left cursor-pointer transition-colors hover:bg-[var(--theme-surface-hover)]"
          style={{ borderColor: 'var(--theme-border)' }}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <FlaskConical
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--theme-text-secondary)' }}
            />
            <span className="min-w-0">
              <span
                className="block text-xs font-semibold"
                style={{ color: 'var(--theme-text-primary)' }}
              >
                {UNDER_DEVELOPMENT_LABEL} ({UNDER_DEVELOPMENT_STYLES.length})
              </span>
              <span
                className="block text-[11px] truncate mt-0.5"
                style={{ color: 'var(--theme-text-secondary)' }}
              >
                {UNDER_DEVELOPMENT_NOTE}
              </span>
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform ${
              showUnderDevelopment ? 'rotate-180' : ''
            }`}
            style={{ color: 'var(--theme-text-secondary)' }}
          />
        </button>
        {showUnderDevelopment && (
          <div id={groupId} className="flex flex-col gap-2">
            {UNDER_DEVELOPMENT_STYLES.map((style) => (
              <StyleRow
                key={style.id}
                style={style}
                isActive={currentStyle === style.id}
                onApply={handleApplyStyle}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
