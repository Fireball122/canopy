import { type ReactNode, useEffect, useState } from 'react';
import { UI_STYLE_IDS, type UiStyleId } from '../../../../components/settings/styleChoices';
import { useSettings } from '../../../../context/SettingsContext';
import { CANOPY_VERSION, getAppVersion } from '../../../../services/hostBridge';
import { SettingsView } from '../../../SettingsView';
import { useIsland } from '../context';
import { Icon, type IconName } from '../icons';
import { ACCENT_SWATCHES, type CssVars, clamp, type IslandTheme, SHORTCUTS, warn } from '../model';
import { Seg } from '../Seg';
import { Slider } from '../Slider';
import { type IslandFlags, type IslandNums, NUM_RANGES } from '../useIslandPrefs';

type Section = 'styles' | 'appearance' | 'island' | 'dock' | 'keys' | 'about' | 'all';

const NAV: ReadonlyArray<{ id: Section; icon: IconName; label: string }> = [
  { id: 'styles', icon: 'grid', label: 'Styles' },
  { id: 'appearance', icon: 'palette', label: 'Appearance' },
  { id: 'island', icon: 'island', label: 'Island' },
  { id: 'dock', icon: 'dock', label: 'Dock' },
  { id: 'keys', icon: 'kbd2', label: 'Shortcuts' },
  { id: 'about', icon: 'info', label: 'About' },
];

const STYLE_LABELS: Record<UiStyleId, { name: string; note: string }> = {
  classic: { name: 'Canopy Classic', note: 'Frosted glass three-column HUD' },
  island: { name: 'Dynamic Island', note: 'Spring-morphing pill with a magnifying dock' },
  tiling: { name: 'Tiling Shell', note: 'Keyboard-first panes and workspaces' },
  aurora: { name: 'Aurora Glass', note: 'Album-art mesh gradient and big type' },
  bento: { name: 'Bento Board', note: 'Drag-and-drop widget grid with profiles' },
};

const THEME_OPTIONS = [
  { value: 'canopy', label: 'Canopy' },
  { value: 'adaptive', label: 'Adaptive' },
  { value: 'light', label: 'Light' },
] as const;

const Row = ({ title, hint, children }: { title: string; hint: string; children: ReactNode }) => (
  <div className="row">
    <div className="rt">
      <b>{title}</b>
      <span>{hint}</span>
    </div>
    <div className="rc">{children}</div>
  </div>
);

interface ToggleProps {
  label: string;
  on: boolean;
  onToggle: () => void;
}

const Toggle = ({ label, on, onToggle }: ToggleProps) => (
  <button type="button" className="tg" aria-label={label} aria-pressed={on} onClick={onToggle} />
);

export const SettingsScene = () => {
  const { settings, updateSettings } = useSettings();
  const { data, prefs, setFlag, setNum, setLook, theme, setTheme, toggleAwake, toggleDnd } =
    useIsland();
  const [section, setSection] = useState<Section>('appearance');
  const [version, setVersion] = useState(CANOPY_VERSION);

  useEffect(() => {
    let alive = true;
    getAppVersion()
      .then((v) => {
        if (alive) setVersion(v);
      })
      .catch((err: unknown) => warn('app version unavailable', err));
    return () => {
      alive = false;
    };
  }, []);

  const flag = (key: keyof IslandFlags, title: string, hint: string) => (
    <Row title={title} hint={hint}>
      <Toggle label={title} on={prefs.flags[key]} onToggle={() => setFlag(key)} />
    </Row>
  );

  const num = (key: keyof IslandNums, title: string, hint: string) => {
    const range = NUM_RANGES[key];
    const value = prefs.nums[key];
    const shown = range.fix ? value.toFixed(range.fix) : String(value);
    return (
      <Row title={title} hint={hint}>
        <Slider
          label={title}
          value={(value - range.min) / (range.max - range.min)}
          keyStep={range.step / (range.max - range.min)}
          onChange={(v) => {
            const raw = range.min + v * (range.max - range.min);
            const stepped = Math.round(raw / range.step) * range.step;
            setNum(key, clamp(Number(stepped.toFixed(2)), range.min, range.max));
          }}
        />
        <output>
          {shown}
          {range.unit}
        </output>
      </Row>
    );
  };

  const accent = prefs.look.accent.toLowerCase();
  const activeStyle: UiStyleId = settings.uiStyle ?? 'classic';

  return (
    <div className={`set${section === 'all' ? ' slim' : ''}`}>
      <div className="card set-nav">
        {NAV.map((item) => (
          <button
            type="button"
            key={item.id}
            className={section === item.id ? 'on' : undefined}
            aria-pressed={section === item.id}
            aria-label={item.label}
            title={item.label}
            onClick={() => setSection(item.id)}
          >
            <Icon name={item.icon} size={16} />
            <span className="lb">{item.label}</span>
          </button>
        ))}
        <div className="sep" />
        <button
          type="button"
          className={section === 'all' ? 'on' : undefined}
          aria-pressed={section === 'all'}
          aria-label="All settings"
          title="All settings"
          onClick={() => setSection('all')}
        >
          <Icon name="sliders" size={16} />
          <span className="lb">All settings</span>
        </button>
        <div className="ver">CANOPY v{version}</div>
      </div>

      {section === 'all' ? (
        <div className="set-app">
          <SettingsView />
        </div>
      ) : (
        <div className="set-body">
          <div className="set-sec on" key={section}>
            {section === 'styles' && (
              <div className="sty">
                {UI_STYLE_IDS.map((id) => {
                  const on = id === activeStyle;
                  return (
                    <button
                      type="button"
                      key={id}
                      className={on ? 'on' : undefined}
                      aria-pressed={on}
                      onClick={() => updateSettings({ uiStyle: id })}
                    >
                      <span className="sty-t">
                        <b>{STYLE_LABELS[id].name}</b>
                        <span>{STYLE_LABELS[id].note}</span>
                      </span>
                      <span className="sty-tag">{on ? 'Active' : 'Switch'}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {section === 'appearance' && (
              <>
                <Row title="Theme mode" hint="Canopy green · accent from album art · light paper">
                  <Seg
                    label="Theme mode"
                    options={THEME_OPTIONS}
                    value={theme}
                    onChange={(v: IslandTheme) => setTheme(v)}
                  />
                </Row>
                <Row title="Canopy accent" hint="Used when theme is Canopy or Light">
                  <div className="sw">
                    {ACCENT_SWATCHES.map((c) => {
                      const style: CssVars = { '--c': c };
                      return (
                        <button
                          type="button"
                          key={c}
                          className={accent === c ? 'on' : undefined}
                          style={style}
                          aria-label={`Accent ${c}`}
                          aria-pressed={accent === c}
                          onClick={() => setLook({ accent: c })}
                        />
                      );
                    })}
                  </div>
                </Row>
                {num('blur', 'Glass blur', 'Backdrop frosting behind the island')}
                {num('radius', 'Card corner radius', 'Roundness of cards and tiles')}
                <Row
                  title="Smooth animations"
                  hint="Spring morphs, scene transitions, micro-motion"
                >
                  <Toggle
                    label="Smooth animations"
                    on={settings.animationsEnabled}
                    onToggle={() =>
                      updateSettings({ animationsEnabled: !settings.animationsEnabled })
                    }
                  />
                </Row>
              </>
            )}
            {section === 'island' && (
              <>
                {flag(
                  'stayPill',
                  'Stay as pill when closed',
                  'Keep a small always-on-screen pill instead of hiding the island',
                )}
                {flag('hover', 'Hover to open', 'Expand the pill when the cursor lands on it')}
                {flag(
                  'autoCollapse',
                  'Auto-collapse on leave',
                  'Snap back to the pill when the cursor leaves',
                )}
                {flag(
                  'expandOnSummon',
                  'Open expanded',
                  'Show the full panel whenever Canopy is summoned',
                )}
                {flag(
                  'droplets',
                  'Notification droplets',
                  'Volume, now playing and status morph out of the pill',
                )}
                {num('drop', 'Droplet duration', 'How long a droplet stays before melting back')}
                {num('pillW', 'Pill width', 'Collapsed island footprint')}
              </>
            )}
            {section === 'dock' && (
              <>
                {num('mag', 'Magnification', 'Peak icon size under the cursor')}
                {flag('labels', 'Icon labels', 'Show tooltips with shortcut hints')}
                <Row title="Awake while open" hint="Keep the display on (stay-awake mode)">
                  <Toggle
                    label="Awake while open"
                    on={data.caffeineActive}
                    onToggle={toggleAwake}
                  />
                </Row>
                <Row title="Do not disturb" hint="Mute droplets and show a moon in the pill">
                  <Toggle label="Do not disturb" on={data.dndActive} onToggle={toggleDnd} />
                </Row>
              </>
            )}
            {section === 'keys' && (
              <div className="keys">
                {SHORTCUTS.map(([keys, label]) => (
                  <div key={label}>
                    {label}
                    <span>
                      {keys
                        .split(' ')
                        .map((k) => (k === '–' ? <span key={k}>–</span> : <kbd key={k}>{k}</kbd>))}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {section === 'about' && (
              <div className="about">
                <div className="capi-lg">
                  <img src="/logo.jpg" alt="Capi" />
                </div>
                <div>
                  <h3>Canopy</h3>
                  <p>Top-edge control centre for Windows · Capi says hi.</p>
                  <dl>
                    <dt>Version</dt>
                    <dd>v{version}</dd>
                    <dt>Repo</dt>
                    <dd>Fireball122/canopy</dd>
                    <dt>Host</dt>
                    <dd>{data.stats.hostname || '—'}</dd>
                    <dt>System</dt>
                    <dd>{data.stats.os_name || '—'}</dd>
                  </dl>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
