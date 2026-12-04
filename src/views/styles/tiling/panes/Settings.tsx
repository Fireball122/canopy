import type React from 'react';
import { useState } from 'react';
import { CANOPY_VERSION, openExternalUrl } from '../../../../services/hostBridge';
import { SettingsView } from '../../../SettingsView';
import { useActions, useMeta } from '../context';
import { APPS_WS } from '../layout';
import { ACCENT_KEYS, type AccentChoice, PAL, PALETTE_KEYS } from '../palettes';
import { Capi, type SegOption, Segs, Slider, Tgl } from '../ui';

/** The regular Settings page (including Settings → Styles) hosted inside a tile. */
export const SettingsHostPane: React.FC = () => {
  const a = useActions();
  return (
    <div className="tl-native" data-tl-native="">
      <SettingsView
        onDirectoryChanged={() => a.refreshWallpapers()}
        onStartAddQuickLaunch={() => a.goWs(APPS_WS)}
      />
    </div>
  );
};

export const ThemePane: React.FC = () => {
  const { prefs, smooth } = useMeta();
  const a = useActions();
  const P = PAL[prefs.palette];
  const derived: AccentChoice[] = ['auto', 'album', 'wall'];
  const effective = prefs.accent === 'auto' ? P.acc : prefs.accent;
  return (
    <>
      <div className="sec-h">palette</div>
      <div className="pals it" style={{ padding: 0 }}>
        {PALETTE_KEYS.map((k) => {
          const p = PAL[k];
          return (
            <button
              key={k}
              type="button"
              tabIndex={-1}
              data-seg="palette"
              aria-pressed={prefs.palette === k}
              className={`pal${prefs.palette === k ? ' on' : ''}`}
              onClick={() => {
                a.setPref('palette', k);
                a.toast(`theme → ${k}`, '◐');
              }}
            >
              <span className="nm">{p.label}</span>
              <span className="sws">
                {[p.base, p.c.red, p.c.peach, p.c.green, p.c.blue, p.c.mauve].map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
            </button>
          );
        })}
        <div
          className="pal"
          style={{
            borderStyle: 'dashed',
            justifyContent: 'center',
            alignItems: 'center',
            cursor: 'default',
          }}
        >
          <span className="dim" style={{ fontSize: 9 }}>
            press <span className="k">t</span> to cycle
          </span>
        </div>
      </div>
      <div className="sec-h">accent</div>
      <div className="acs it">
        {ACCENT_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            tabIndex={-1}
            data-seg="accent"
            title={k}
            aria-label={`Accent ${k}`}
            aria-pressed={effective === k}
            className={`ac${effective === k ? ' on' : ''}`}
            style={{ background: P.c[k] }}
            onClick={() => {
              a.setPref('accent', k);
              a.msg(`accent → ${k}`);
            }}
          />
        ))}
      </div>
      <div className="row it derive">
        <span className="sub f1">derive from</span>
        <span className="segs" role="group" aria-label="accent source">
          {derived.map((v) => (
            <button
              key={v}
              type="button"
              tabIndex={-1}
              data-seg="accent"
              aria-pressed={prefs.accent === v}
              className={`seg-btn${prefs.accent === v ? ' on' : ''}`}
              onClick={() => {
                a.setPref('accent', v);
                a.msg(`accent → ${v}`);
              }}
            >
              {v === 'auto' ? 'palette' : v === 'album' ? 'album art' : 'wallpaper'}
            </button>
          ))}
        </span>
      </div>
      <div className="sec-h">tiles</div>
      <div className="slrow it">
        <span className="nm">gaps</span>
        <Slider
          value={prefs.gap}
          min={0}
          max={14}
          step={1}
          label="Tile gaps"
          onChange={(v) => a.setPref('gap', v)}
        />
        <span className="vl">{prefs.gap}px</span>
      </div>
      <div className="slrow it">
        <span className="nm">glass</span>
        <Slider
          value={prefs.glass}
          min={30}
          max={100}
          step={5}
          label="Panel glass opacity"
          onChange={(v) => a.setPref('glass', v)}
        />
        <span className="vl">{prefs.glass}%</span>
      </div>
      <div className="slrow it">
        <span className="nm">corners</span>
        <Segs
          name="radius"
          value={prefs.radius}
          options={[
            { value: 0, label: 'sharp' },
            { value: 3, label: 'soft' },
            { value: 8, label: 'round' },
          ]}
          onChange={(v) => a.setPref('radius', v)}
        />
      </div>
      <div className="sec-h">display</div>
      <Tgl
        on={prefs.titlebars}
        label="tile titlebars"
        onToggle={() => a.setPref('titlebars', !prefs.titlebars)}
      />
      <Tgl
        on={prefs.scan}
        label="crt scanlines"
        hint="fx"
        onToggle={() => a.setPref('scan', !prefs.scan)}
      />
      <Tgl on={smooth} label="smooth animations" onToggle={() => a.setSmooth(!smooth)} />
    </>
  );
};

const KEYS: [string, string][] = [
  ['hjkl', 'focus'],
  ['⇧hjkl', 'swap'],
  ['⏎ / esc', 'zoom'],
  ['1-9 · 0', 'workspace'],
  ['F1-F6', 'quick launch'],
  ['m · ⇧M', 'mute · mute mic'],
  [': ^K', 'palette'],
  ['space', 'play'],
  ['n p', 'track'],
  ['t a', 'theme · accent'],
  ['r', 'new reminder'],
  [':remind …', 'quick reminder'],
  ['`', 'retract'],
];

export const KeysPane: React.FC = () => (
  <div className="keys">
    {KEYS.map(([k, v]) => (
      <div key={k} className="kv">
        <span>{k}</span>
        <span>{v}</span>
      </div>
    ))}
  </div>
);

export const QUIPS = [
  'capi: i grow best in the dark 🍄',
  'capi: have you tried :nord?',
  'capi: 40 bands, zero stress',
  'capi: gaps are a lifestyle',
  'capi: press ? for the secret keys',
  'capi: spores loaded. ready.',
];

export const AboutPane: React.FC = () => {
  const [quip, setQuip] = useState("capi: hello, i'm capi 🍄");
  return (
    <div className="about">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Poke capi"
        onClick={() => setQuip(QUIPS[Math.floor(Math.random() * QUIPS.length)])}
      >
        <Capi />
      </button>
      <div className="col f1 gap4">
        <b style={{ font: '600 14px var(--font-cond)', letterSpacing: '.06em' }}>
          CANOPY v{CANOPY_VERSION}
        </b>
        <div className="bubble">{quip}</div>
        <button
          type="button"
          tabIndex={-1}
          className="dim"
          style={{ fontSize: 9, textAlign: 'left' }}
          onClick={() => void openExternalUrl('https://github.com/Fireball122/canopy')}
        >
          Fireball122/canopy · tiling shell
        </button>
      </div>
    </div>
  );
};

type SideTab = 'theme' | 'keys' | 'about';
const SIDE_TABS: SegOption<SideTab>[] = [
  { value: 'theme', label: 'theme' },
  { value: 'keys', label: 'keys' },
  { value: 'about', label: 'about' },
];

/** Slim rice column next to the Preferences tile: theme / keys / about behind one switcher. */
export const SidePane: React.FC = () => {
  const [tab, setTab] = useState<SideTab>('theme');
  return (
    <>
      <div className="side-tabs">
        <Segs name="rice panel" value={tab} options={SIDE_TABS} onChange={setTab} />
      </div>
      <div className="side-body" key={tab}>
        {tab === 'theme' ? <ThemePane /> : tab === 'keys' ? <KeysPane /> : <AboutPane />}
      </div>
    </>
  );
};
