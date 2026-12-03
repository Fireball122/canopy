import type React from 'react';
import { useState } from 'react';
import { UI_STYLE_IDS, type UiStyleId } from '../../../../components/settings/styleChoices';
import { useSettings } from '../../../../context/SettingsContext';
import { CANOPY_VERSION } from '../../../../services/hostBridge';
import { SettingsView } from '../../../SettingsView';
import { type AuroraTheme, css } from '../color';
import { useThrottled } from '../hooks';
import type { AuroraModePref, AuroraPrefs, AuroraTint } from '../prefs';
import { Seg, Slider, Switch } from '../Slider';
import { rise } from '../shared';

type Section = 'styles' | 'appearance' | 'motion' | 'canopy';

const SECTIONS: Array<{ id: Section; label: string }> = [
  { id: 'styles', label: 'Styles' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'motion', label: 'Motion' },
  { id: 'canopy', label: 'All settings' },
];

const STYLE_LABELS: Record<UiStyleId, { name: string; blurb: string }> = {
  classic: { name: 'Classic', blurb: 'Frosted three-column HUD' },
  island: { name: 'Island', blurb: 'Spring-morph pill and dock' },
  tiling: { name: 'Tiling', blurb: 'Keyboard-first tiled panes' },
  aurora: { name: 'Aurora', blurb: 'Album-art glass and lyrics' },
  bento: { name: 'Bento', blurb: 'Draggable widget board' },
};

const STYLE_CHOICES = UI_STYLE_IDS.map((id) => ({ id, ...STYLE_LABELS[id] }));

const MODE_OPTIONS: Array<{ value: AuroraModePref; label: string }> = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'auto', label: 'Auto' },
];

const TINT_OPTIONS: Array<{ value: AuroraTint; label: string }> = [
  { value: 'art', label: 'Album art' },
  { value: 'wallpaper', label: 'Wallpaper' },
  { value: 'canopy', label: 'Canopy' },
];

const Row: React.FC<{ title: string; desc: string; children: React.ReactNode }> = ({
  title,
  desc,
  children,
}) => (
  <div className="au-row">
    <div className="tx">
      <b>{title}</b>
      <span>{desc}</span>
    </div>
    {children}
  </div>
);

const SliderRow: React.FC<{
  title: string;
  desc: string;
  min: number;
  max: number;
  value: number;
  digits: number;
  onChange: (v: number) => void;
}> = ({ title, desc, min, max, value, digits, onChange }) => {
  const throttled = useThrottled(onChange, 120);
  return (
    <Row title={title} desc={desc}>
      <div className="ctrl">
        <Slider
          value={(value - min) / (max - min)}
          label={title}
          valueText={value.toFixed(digits)}
          onInput={(p) => throttled(min + p * (max - min))}
          onCommit={(p) => onChange(min + p * (max - min))}
        />
        <span className="val">{value.toFixed(digits)}</span>
      </div>
    </Row>
  );
};

interface SettingsSceneProps {
  prefs: AuroraPrefs;
  onPrefs: (patch: Partial<AuroraPrefs>) => void;
  theme: AuroraTheme;
}

export const SettingsScene: React.FC<SettingsSceneProps> = ({ prefs, onPrefs, theme }) => {
  const { settings, updateSettings } = useSettings();
  const [section, setSection] = useState<Section>('styles');
  const activeStyle: UiStyleId = settings.uiStyle ?? 'classic';

  return (
    <>
      <div className="au-s-head au-rise" style={rise(0)}>
        <div className="au-m-tabs" role="tablist" aria-label="Settings sections">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={section === s.id}
              className={section === s.id ? 'on' : undefined}
              onClick={() => setSection(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="au-chip">v{CANOPY_VERSION}</span>
      </div>

      {section === 'styles' && (
        <div className="au-s-body au-scroll au-rise" style={rise(1)} key="styles">
          <div className="au-styles" role="radiogroup" aria-label="Interface style">
            {STYLE_CHOICES.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={activeStyle === s.id}
                className={`au-style-opt${activeStyle === s.id ? ' on' : ''}`}
                onClick={() => {
                  if (activeStyle !== s.id) updateSettings({ uiStyle: s.id });
                }}
              >
                <b>{s.name}</b>
                <span>{s.blurb}</span>
                <em>{activeStyle === s.id ? 'Active' : 'Switch'}</em>
              </button>
            ))}
          </div>
        </div>
      )}

      {section === 'canopy' && (
        <div className="au-s-host au-rise" style={rise(1)}>
          <div className="au-s-inner">
            <SettingsView />
          </div>
        </div>
      )}

      {section === 'appearance' && (
        <div className="au-s-body au-scroll au-rise" style={rise(1)} key="appearance">
          <Row title="Theme mode" desc="Dark glass, light glass, or follow the clock">
            <Seg
              value={prefs.mode}
              label="Theme mode"
              options={MODE_OPTIONS}
              onChange={(mode) => onPrefs({ mode })}
            />
          </Row>
          <Row title="Tint source" desc="What the aurora and accent are built from">
            <Seg
              value={prefs.tint}
              label="Tint source"
              options={TINT_OPTIONS}
              onChange={(tint) => onPrefs({ tint })}
            />
          </Row>
          <SliderRow
            title="Colour vibrance"
            desc="Saturation pushed into the aurora"
            min={0.5}
            max={1.5}
            value={prefs.vib}
            digits={2}
            onChange={(vib) => onPrefs({ vib })}
          />
          <SliderRow
            title="Aurora drift speed"
            desc="How slowly the colours move"
            min={0}
            max={3}
            value={prefs.speed}
            digits={2}
            onChange={(speed) => onPrefs({ speed })}
          />
          <SliderRow
            title="Film grain"
            desc="Fine texture over the glass"
            min={0}
            max={0.2}
            value={prefs.grain}
            digits={2}
            onChange={(grain) => onPrefs({ grain })}
          />
          <Row title="Extracted palette" desc="Four colours + accent · text contrast ratio">
            <div className="au-pal">
              {theme.blobs.map((b) => (
                <i key={css(b)} style={{ background: css(b) }} />
              ))}
              <i className="accent" style={{ background: css(theme.accent) }} />
              <em>
                {theme.ratio.toFixed(1)}:1 · {theme.ratio >= 7 ? 'AAA' : 'AA'}
              </em>
            </div>
          </Row>
        </div>
      )}

      {section === 'motion' && (
        <div className="au-s-body au-scroll au-rise" style={rise(1)} key="motion">
          <Row title="Smooth animations" desc="Hardware-accelerated slide and fade transitions">
            <Switch
              on={settings.animationsEnabled}
              label="Smooth animations"
              onChange={(on) => updateSettings({ animationsEnabled: on })}
            />
          </Row>
          <Row title="Cursor parallax" desc="Aurora and cover drift subtly with the pointer">
            <Switch
              on={prefs.parallax}
              label="Cursor parallax"
              onChange={(parallax) => onPrefs({ parallax })}
            />
          </Row>
          <SliderRow
            title="Visualizer intensity"
            desc="Amplitude of the audio ring"
            min={0.5}
            max={2.5}
            value={settings.visualizerSensitivity}
            digits={2}
            onChange={(v) => updateSettings({ visualizerSensitivity: v })}
          />
          <SliderRow
            title="Lyric edge blur"
            desc="How much distant lyric lines fade out of focus"
            min={0}
            max={2}
            value={prefs.lyricBlur}
            digits={2}
            onChange={(lyricBlur) => onPrefs({ lyricBlur })}
          />
        </div>
      )}
    </>
  );
};
