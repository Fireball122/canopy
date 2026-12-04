import { type ReactNode, useEffect, useState } from 'react';
import { UI_STYLE_IDS, type UiStyleId } from '../../../../components/settings/styleChoices';
import { type CanopySettings, useSettings } from '../../../../context/SettingsContext';
import {
  applyUpdate,
  CANOPY_VERSION,
  checkForUpdates,
  getAppVersion,
  openExternalUrl,
  openLogFolder,
  reloadUi,
  setLaunchOnStartup,
  type UpdateCheckResult,
} from '../../../../services/hostBridge';
import { SettingsView } from '../../../SettingsView';
import { useIsland } from '../context';
import { Icon, type IconName } from '../icons';
import { ACCENT_SWATCHES, type CssVars, clamp, SHORTCUTS, warn } from '../model';
import { errText, reportFail } from '../notices';
import { Seg } from '../Seg';
import { Slider } from '../Slider';
import { type IslandFlags, type IslandNums, NUM_RANGES } from '../useIslandPrefs';

type Section =
  | 'styles'
  | 'appearance'
  | 'general'
  | 'widgets'
  | 'island'
  | 'dock'
  | 'keys'
  | 'about'
  | 'all';

const NAV: ReadonlyArray<{ id: Section; icon: IconName; label: string }> = [
  { id: 'styles', icon: 'grid', label: 'Styles' },
  { id: 'appearance', icon: 'palette', label: 'Appearance' },
  { id: 'general', icon: 'clock', label: 'General' },
  { id: 'widgets', icon: 'app', label: 'Dashboard' },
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

type ThemeChoice = 'canopy' | 'adaptive' | 'light' | 'auto';
const THEME_OPTIONS = [
  { value: 'canopy', label: 'Canopy' },
  { value: 'adaptive', label: 'Adaptive' },
  { value: 'light', label: 'Light' },
  { value: 'auto', label: 'Auto' },
] as const;
const CLOCK_OPTIONS = [
  { value: '24h', label: '24-hour' },
  { value: '12h', label: '12-hour' },
] as const;
const WEEK_OPTIONS = [
  { value: 'monday', label: 'Monday' },
  { value: 'sunday', label: 'Sunday' },
] as const;
const UNIT_OPTIONS = [
  { value: 'celsius', label: '°C' },
  { value: 'fahrenheit', label: '°F' },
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

type BoolKey = {
  [K in keyof CanopySettings]-?: NonNullable<CanopySettings[K]> extends boolean ? K : never;
}[keyof CanopySettings];

const AboutPane = ({ version }: { version: string }) => {
  const { data, notify } = useIsland();
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<UpdateCheckResult | null>(null);
  const [installing, setInstalling] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      setUpdate(await checkForUpdates(version));
    } catch (err) {
      warn('update check failed', err);
      setUpdate({
        currentVersion: version,
        latestVersion: version,
        updateAvailable: false,
        error: errText(err),
      });
    } finally {
      setChecking(false);
    }
  };

  const install = async () => {
    if (!update?.downloadUrl) return;
    setInstalling(true);
    try {
      if (!(await applyUpdate(update.downloadUrl)))
        throw new Error('The host could not start the installer');
    } catch (err) {
      warn('could not apply update', err);
      setInstalling(false);
      reportFail(notify, "Couldn't install the update", errText(err), 'download');
    }
  };

  const host = (fn: () => Promise<unknown>, title: string) =>
    fn().catch((err: unknown) => {
      warn(title, err);
      reportFail(notify, title, errText(err), 'info');
    });

  return (
    <div className="about">
      <div className="capi-lg">
        <img src="/logo.jpg" alt="Capi" draggable={false} />
      </div>
      <div className="about-b">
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
        <div className="about-act">
          <button type="button" className="tchip" disabled={checking} onClick={() => void check()}>
            <Icon name="refresh" size={13} className={checking ? 'spin' : undefined} />
            Check for updates
          </button>
          <button
            type="button"
            className="tchip"
            onClick={() => void host(openLogFolder, "Couldn't open the log folder")}
          >
            <Icon name="folder" size={13} />
            Logs
          </button>
          <button
            type="button"
            className="tchip"
            onClick={() =>
              void host(
                () => reloadUi().catch(() => window.location.reload()),
                "Couldn't reload the UI",
              )
            }
          >
            <Icon name="restart" size={13} />
            Reload UI
          </button>
        </div>
        {update && (
          <p className={`upd${update.error ? ' bad' : ''}`} role="status">
            {update.error ? (
              `Update check failed: ${update.error}`
            ) : update.updateAvailable ? (
              <>
                Version {update.latestVersion} is available.{' '}
                {update.downloadUrl && (
                  <button
                    type="button"
                    className="lnk"
                    disabled={installing}
                    onClick={() => void install()}
                  >
                    {installing ? 'Starting installer…' : 'Download & install'}
                  </button>
                )}
                {update.releaseUrl && (
                  <button
                    type="button"
                    className="lnk"
                    onClick={() =>
                      void host(
                        () => openExternalUrl(update.releaseUrl ?? ''),
                        "Couldn't open the release page",
                      )
                    }
                  >
                    Release notes
                  </button>
                )}
              </>
            ) : (
              'Canopy is up to date.'
            )}
          </p>
        )}
      </div>
    </div>
  );
};

export const SettingsScene = () => {
  const { settings, updateSettings } = useSettings();
  const { data, prefs, setFlag, setNum, setLook, toggleAwake, toggleDnd, notify } = useIsland();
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

  const setting = (key: BoolKey, title: string, hint: string, fallbackOn = false) => {
    const stored = settings[key];
    const on = typeof stored === 'boolean' ? stored : fallbackOn;
    return (
      <Row title={title} hint={hint}>
        <Toggle
          label={title}
          on={on}
          onToggle={() => updateSettings({ [key]: !on } as Partial<CanopySettings>)}
        />
      </Row>
    );
  };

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

  const accent = (settings.customAccentColor || prefs.look.accent).toLowerCase();
  const activeStyle: UiStyleId = settings.uiStyle ?? 'classic';
  const themeChoice: ThemeChoice = settings.themeMode === 'dark' ? 'canopy' : settings.themeMode;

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
                <Row
                  title="Theme mode"
                  hint="Canopy green · accent from album art · light paper · follow Windows"
                >
                  <Seg
                    label="Theme mode"
                    options={THEME_OPTIONS}
                    value={themeChoice}
                    onChange={(v: ThemeChoice) => updateSettings({ themeMode: v })}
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
                          onClick={() => {
                            setLook({ accent: c });
                            updateSettings({ customAccentColor: c });
                          }}
                        />
                      );
                    })}
                  </div>
                </Row>
                {num('blur', 'Glass blur', 'Backdrop frosting behind the island')}
                {num('radius', 'Card corner radius', 'Roundness of cards and tiles')}
                {setting(
                  'animationsEnabled',
                  'Smooth animations',
                  'Spring morphs, scene transitions, micro-motion',
                  true,
                )}
              </>
            )}
            {section === 'general' && (
              <>
                <Row title="Clock format" hint="Pill, header and reminders">
                  <Seg
                    label="Clock format"
                    options={CLOCK_OPTIONS}
                    value={settings.clockFormat}
                    onChange={(v) => updateSettings({ clockFormat: v })}
                  />
                </Row>
                {setting('showSeconds', 'Show seconds', 'Live second counter in the header clock')}
                <Row title="First day of week" hint="Calendar alignment">
                  <Seg
                    label="First day of week"
                    options={WEEK_OPTIONS}
                    value={settings.calendarFirstDay}
                    onChange={(v) => updateSettings({ calendarFirstDay: v })}
                  />
                </Row>
                <Row title="Temperature unit" hint="Weather readings">
                  <Seg
                    label="Temperature unit"
                    options={UNIT_OPTIONS}
                    value={settings.temperatureUnit}
                    onChange={(v) => updateSettings({ temperatureUnit: v })}
                  />
                </Row>
                <Row title="Launch on startup" hint="Start Canopy when you sign in to Windows">
                  <Toggle
                    label="Launch on startup"
                    on={settings.launchOnStartup}
                    onToggle={() => {
                      const next = !settings.launchOnStartup;
                      updateSettings({ launchOnStartup: next });
                      setLaunchOnStartup(next).catch((err: unknown) => {
                        warn('could not change launch on startup', err);
                        updateSettings({ launchOnStartup: !next });
                        reportFail(
                          notify,
                          "Couldn't change launch on startup",
                          errText(err),
                          'power',
                        );
                      });
                    }}
                  />
                </Row>
                {setting(
                  'showTerminalTab',
                  'Terminal scene',
                  'Add a PowerShell terminal to the dock',
                )}
              </>
            )}
            {section === 'widgets' && (
              <>
                {setting(
                  'showWeatherWidget',
                  'Weather card',
                  'Current conditions on the dashboard',
                  true,
                )}
                {setting(
                  'showCalendarWidget',
                  'Calendar & reminders',
                  'Next event and week strip',
                  true,
                )}
                {setting('showQuickAppsDock', 'Quick launch', 'Pinned app shortcuts', true)}
                {setting('showSystemSpecs', 'CPU & memory', 'Live load cards', true)}
                {setting(
                  'showVolumeSlider',
                  'Volume slider',
                  'Master volume on the dashboard',
                  true,
                )}
                {setting('showMicSlider', 'Microphone slider', 'Mic level and mute', true)}
                {setting(
                  'enableBrightnessSlider',
                  'Brightness slider',
                  'For laptops and DDC/CI monitors',
                )}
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
            {section === 'about' && <AboutPane version={version} />}
          </div>
        </div>
      )}
    </div>
  );
};
