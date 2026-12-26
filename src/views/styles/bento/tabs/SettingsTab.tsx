import { type ReactNode, useEffect, useState } from 'react';
import {
  isUiStyleId,
  styleBadge,
  UI_STYLE_IDS,
  UI_STYLE_META,
  type UiStyleId,
} from '../../../../components/settings/styleChoices';
import { useSettings } from '../../../../context/SettingsContext';
import {
  applyUpdate,
  CANOPY_VERSION,
  checkForUpdates,
  getAppVersion,
  isWebViewHost,
  setLaunchOnStartup,
  type UpdateCheckResult,
} from '../../../../services/hostBridge';
import { SettingsView } from '../../../SettingsView';
import type { BoardState } from '../board-state';
import { isBuiltinProfile } from '../catalog';
import { useBento } from '../context';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { ProfileThumb } from '../overlays';
import { ACCENTS } from '../prefs';
import { useBentoTheme } from '../theme';
import { useToast } from '../toast';
import type { CssVars } from '../types';
import { Chip, Hd, Seg, Slider, Switch } from '../ui';

type SetTab = 'styles' | 'appearance' | 'dashboard' | 'system' | 'all';

type StyleMeta = {
  name: string;
  sub: string;
  icon: IconName;
  hue: number;
};

/** Picker copy per style. Shared names/blurbs from styleChoices.ts with Bento icon & hue. */
const STYLE_VISUAL: Record<UiStyleId, { icon: IconName; hue: number }> = {
  classic: { icon: 'monitor', hue: 112 },
  island: { icon: 'apps', hue: 262 },
  tiling: { icon: 'terminal', hue: 140 },
  aurora: { icon: 'star', hue: 14 },
  bento: { icon: 'grid', hue: 200 },
};

const STYLE_META: Record<UiStyleId, StyleMeta> = {
  classic: {
    name: UI_STYLE_META.classic.shortName,
    sub: UI_STYLE_META.classic.blurb,
    ...STYLE_VISUAL.classic,
  },
  island: {
    name: UI_STYLE_META.island.shortName,
    sub: UI_STYLE_META.island.blurb,
    ...STYLE_VISUAL.island,
  },
  tiling: {
    name: UI_STYLE_META.tiling.shortName,
    sub: UI_STYLE_META.tiling.blurb,
    ...STYLE_VISUAL.tiling,
  },
  aurora: {
    name: UI_STYLE_META.aurora.shortName,
    sub: UI_STYLE_META.aurora.blurb,
    ...STYLE_VISUAL.aurora,
  },
  bento: {
    name: UI_STYLE_META.bento.shortName,
    sub: UI_STYLE_META.bento.blurb,
    ...STYLE_VISUAL.bento,
  },
};

function StylesPanel() {
  const { settings, updateSettings } = useSettings();
  const current: UiStyleId = isUiStyleId(settings.uiStyle) ? settings.uiStyle : 'classic';
  return (
    <div className="stl">
      {UI_STYLE_IDS.map((id, i) => {
        const s = STYLE_META[id];
        const on = id === current;
        const style: CssVars = { '--h': s.hue, '--d': `${i * 0.04}s` };
        return (
          <button
            key={id}
            type="button"
            className={on ? 'card stl-i on' : 'card stl-i'}
            style={style}
            aria-pressed={on}
            onClick={() => {
              if (!on) updateSettings({ uiStyle: id });
            }}
          >
            <span className={`stl-pv pv-${id}`} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="stl-nm">
              <Icon name={s.icon} />
              <b>{s.name}</b>
            </span>
            <small>{s.sub}</small>
            <span className="stl-st">
              {on ? <Icon name="check" /> : null}
              {styleBadge(id, on)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="row2">
      <div>
        <b>{title}</b>
        <small>{sub}</small>
      </div>
      {children}
    </div>
  );
}

function ValueSlider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const { label, value, min, max, onChange } = props;
  return (
    <>
      <Slider
        label={label}
        value={(value - min) / (max - min)}
        onChange={(v) => onChange(Math.round(min + v * (max - min)))}
      />
      <em>{Math.round(value)}</em>
    </>
  );
}

function card(hue: number, delay: string): CssVars {
  return { '--h': hue, '--d': delay };
}

function AppearancePanel() {
  const { prefs, patchPrefs } = useBento();
  const theme = useBentoTheme();
  const { settings, updateSettings } = useSettings();
  return (
    <>
      <div className="card sc" style={card(112, '0s')}>
        <Hd icon="palette" label="Theme & accent" />
        <Row title="Theme mode" sub="Canopy dark, light, or follow the album art">
          <Seg
            variant="sm"
            label="Theme mode"
            value={theme.choice}
            onChange={theme.setChoice}
            options={[
              { value: 'canopy', label: 'Canopy' },
              { value: 'light', label: 'Light' },
              { value: 'adaptive', label: 'Adaptive' },
            ]}
          />
        </Row>
        <Row title="Accent" sub="Used by the nav thumb, buttons & toggles">
          <div className="sw-row">
            {ACCENTS.map((a, i) => {
              const style: CssVars = { '--c': `hsl(${a.h} ${a.s}% ${a.l}%)` };
              const on = i === prefs.accent && theme.choice !== 'adaptive';
              return (
                <button
                  key={a.name}
                  type="button"
                  className={on ? 'swatch on' : 'swatch'}
                  style={style}
                  title={a.name}
                  aria-label={`${a.name} accent`}
                  aria-pressed={on}
                  onClick={() => {
                    patchPrefs({ accent: i });
                    if (theme.choice === 'adaptive') theme.setChoice('canopy');
                  }}
                />
              );
            })}
          </div>
        </Row>
        <Row title="Smooth animations" sub="Spring easing, reflow & wiggle">
          <Switch
            label="Smooth animations"
            on={settings.animationsEnabled}
            onChange={(animationsEnabled) => updateSettings({ animationsEnabled })}
          />
        </Row>
      </div>
      <div className="card sc" style={card(172, '.05s')}>
        <Hd icon="layout" label="Shape & glass" />
        <Row title="Card radius" sub="Squircle corner size">
          <ValueSlider
            label="Card radius"
            value={prefs.radius}
            min={12}
            max={34}
            onChange={(radius) => patchPrefs({ radius })}
          />
        </Row>
        <Row title="Glass blur" sub="Backdrop frost strength">
          <ValueSlider
            label="Glass blur"
            value={prefs.blur}
            min={0}
            max={44}
            onChange={(blur) => patchPrefs({ blur })}
          />
        </Row>
        <Row title="Snap guides" sub="Show the 12×6 grid while editing">
          <Switch
            label="Snap guides"
            on={prefs.guides}
            onChange={(guides) => patchPrefs({ guides })}
          />
        </Row>
        <Row title="Wiggle in edit mode" sub="iOS-style jiggle on cards">
          <Switch label="Wiggle" on={prefs.wiggle} onChange={(wiggle) => patchPrefs({ wiggle })} />
        </Row>
      </div>
    </>
  );
}

function DashboardPanel({ board }: { board: BoardState }) {
  const { prefs, patchPrefs } = useBento();
  return (
    <>
      <div className="card sc" style={card(42, '0s')}>
        <Hd icon="layout" label="Layout profiles" />
        <div>
          {Object.keys(board.profiles).map((n) => {
            const items = n === board.active ? board.items : board.profiles[n];
            const builtin = isBuiltinProfile(n);
            return (
              <div key={n} className="pfl">
                <ProfileThumb items={items} />
                <div>
                  <b>{n}</b>
                  <small>
                    {items.length} widgets · {builtin ? 'built-in' : 'custom'}
                  </small>
                </div>
                {n === board.active ? (
                  <Chip ac>Active</Chip>
                ) : (
                  <button
                    type="button"
                    className="btn btn-mini"
                    onClick={() => board.switchProfile(n)}
                  >
                    Apply
                  </button>
                )}
                {builtin ? null : (
                  <button
                    type="button"
                    className="btn sq btn-mini"
                    aria-label={`Delete profile ${n}`}
                    onClick={() => board.deleteProfile(n)}
                  >
                    <Icon name="trash" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="card sc" style={card(350, '.05s')}>
        <Hd icon="power" label="Power saving" />
        <Row
          title="Hide widgets in sleep"
          sub="Pause animation & telemetry when the panel is parked"
        >
          <Switch
            label="Pause when parked"
            on={prefs.sleep}
            onChange={(sleep) => patchPrefs({ sleep })}
          />
        </Row>
        <div className="kvl">
          <div>
            Grid<b>12 × 6 · 8px gap</b>
          </div>
          <div>
            Sizes<b>S · M · L</b>
          </div>
          <div>
            Storage<b>localStorage</b>
          </div>
        </div>
      </div>
    </>
  );
}

function SystemPanel() {
  const { settings, updateSettings } = useSettings();
  const toast = useToast();
  const stats = useLive((p) => p.stats);
  const [version, setVersion] = useState(CANOPY_VERSION);
  const [update, setUpdate] = useState<UpdateCheckResult | null>(null);
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      const current = await getAppVersion();
      setVersion(current);
      setUpdate(await checkForUpdates(current));
    } catch (error) {
      console.warn('[bento] update check failed', error);
      toast('Could not reach GitHub releases', { icon: 'x' });
    } finally {
      setChecking(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: one check when the panel opens
  useEffect(() => {
    void check();
  }, []);

  const anchor =
    settings.panelAnchor === 'top-left'
      ? 'Left'
      : settings.panelAnchor === 'top-right'
        ? 'Right'
        : 'Center';

  return (
    <>
      <div className="card sc" style={card(112, '0s')}>
        <Hd icon="power" label="Startup & window" />
        <Row title="Launch on Windows boot" sub="Start minimized in the system tray">
          <Switch
            label="Launch on boot"
            on={settings.launchOnStartup}
            onChange={(launchOnStartup) => {
              setLaunchOnStartup(launchOnStartup)
                .then(() => updateSettings({ launchOnStartup }))
                .catch((error: unknown) => {
                  console.warn('[bento] could not change launch-on-startup', error);
                  toast("Couldn't change launch on startup", { icon: 'x' });
                });
            }}
          />
        </Row>
        <Row title="Top bezel hover trigger" sub="Slide down when the cursor hits the top edge">
          <Switch
            label="Top bezel trigger"
            on={settings.topHoverTrigger}
            onChange={(topHoverTrigger) => updateSettings({ topHoverTrigger })}
          />
        </Row>
        <Row title="Screen anchor" sub="Where the overlay aligns on the monitor">
          <Seg
            variant="sm"
            label="Screen anchor"
            value={anchor}
            onChange={(next) =>
              updateSettings({
                panelAnchor:
                  next === 'Left' ? 'top-left' : next === 'Right' ? 'top-right' : 'top-center',
              })
            }
            options={[
              { value: 'Left', label: 'Left' },
              { value: 'Center', label: 'Center' },
              { value: 'Right', label: 'Right' },
            ]}
          />
        </Row>
      </div>
      <div className="card sc" style={card(200, '.05s')}>
        <Hd icon="monitor" label="Device & environment" />
        <div className="kvl">
          <div>
            Host<b>{stats.hostname}</b>
          </div>
          <div>
            System<b>{stats.os_name}</b>
          </div>
          <div>
            Uptime<b>{stats.uptime_formatted}</b>
          </div>
          <div>
            UI runtime<b>{isWebViewHost() ? 'WebView2' : 'Browser'}</b>
          </div>
        </div>
        <Row
          title={`Canopy v${version}`}
          sub={
            update?.error
              ? `Update check failed: ${update.error}`
              : update?.updateAvailable
                ? `Update ready: v${update.latestVersion}`
                : 'You are up to date'
          }
        >
          {update?.updateAvailable && update.downloadUrl ? (
            <button
              type="button"
              className="btn pri"
              onClick={() => {
                toast(`Downloading v${update.latestVersion}…`, { icon: 'down', ms: 1800 });
                applyUpdate(update.downloadUrl ?? '').catch((error: unknown) => {
                  console.warn('[bento] update failed', error);
                  toast(error instanceof Error ? error.message : 'The update failed', {
                    icon: 'x',
                  });
                });
              }}
            >
              <Icon name="down" />
              Update
            </button>
          ) : (
            <button type="button" className="btn" disabled={checking} onClick={() => void check()}>
              <Icon name="refresh" />
              {checking ? 'Checking…' : 'Check'}
            </button>
          )}
        </Row>
      </div>
    </>
  );
}

export function SettingsTab({ board }: { board: BoardState }) {
  const [tab, setTab] = useState<SetTab>('styles');
  const hue: CssVars = { '--h': 112 };
  return (
    <div className="set">
      <div className="card set-h" style={hue}>
        <Seg
          label="Settings section"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'styles', label: 'Styles', icon: 'layout' },
            { value: 'appearance', label: 'Appearance', icon: 'palette' },
            { value: 'dashboard', label: 'Dashboard', icon: 'grid' },
            { value: 'system', label: 'System', icon: 'power' },
            { value: 'all', label: 'All settings', icon: 'gear' },
          ]}
        />
      </div>
      {tab === 'all' ? (
        <div className="set-all">
          <SettingsView />
        </div>
      ) : tab === 'styles' ? (
        <StylesPanel />
      ) : (
        <div className="set-b">
          {tab === 'appearance' ? <AppearancePanel /> : null}
          {tab === 'dashboard' ? <DashboardPanel board={board} /> : null}
          {tab === 'system' ? <SystemPanel /> : null}
        </div>
      )}
    </div>
  );
}
