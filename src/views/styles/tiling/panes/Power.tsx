import type React from 'react';
import { useState } from 'react';
import {
  CANOPY_VERSION,
  getPowerMode,
  type PowerModeState,
  togglePowerSaver,
} from '../../../../services/hostBridge';
import { useActions, useData } from '../context';
import { POWER_ITEMS } from '../power';
import { Meter, Tgl } from '../ui';
import { usePoll, useVisible } from './shared';

export const PowerActionsPane: React.FC = () => {
  const a = useActions();
  return (
    <div className="col gap4" style={{ height: '100%' }}>
      {POWER_ITEMS.map((p) => (
        <button
          key={p.id}
          type="button"
          tabIndex={-1}
          className="net-li it"
          style={{ gridTemplateColumns: '22px 1fr auto', flex: 1, minHeight: 0 }}
          onClick={() => a.requestPower(p.id)}
        >
          <span className="g acc" style={{ fontSize: 14 }}>
            {p.glyph}
          </span>
          <span>
            <b style={{ font: '600 13px var(--font-cond)', letterSpacing: '.04em' }}>{p.label}</b>
            <br />
            <span className="dim" style={{ fontSize: 11 }}>
              {p.desc}
            </span>
          </span>
          <span className="dim">{p.delay ? `${p.delay}s delay` : 'instant'}</span>
        </button>
      ))}
    </div>
  );
};

export const PowerSessionPane: React.FC = () => {
  const { stats, battery } = useData();
  const pct = battery?.has_battery ? Math.round(battery.percent) : null;
  return (
    <>
      <div className="kv">
        <span>user</span>
        <span>
          {stats.username}@{stats.hostname.toLowerCase()}
        </span>
      </div>
      <div className="kv">
        <span>uptime</span>
        <span>{stats.uptime_formatted.replace(/^up\s+/i, '') || '—'}</span>
      </div>
      <div className="kv">
        <span>battery</span>
        <span className="ok">
          {!battery
            ? '—'
            : pct === null
              ? 'AC · no battery'
              : `${battery.charging ? 'AC' : 'battery'} · ${pct}%${battery.charging ? ' charging' : ''}`}
        </span>
      </div>
      {pct !== null ? (
        <div style={{ margin: '4px 0 6px' }}>
          <Meter pct={pct} color={pct < 20 ? 'var(--red)' : 'var(--green)'} />
        </div>
      ) : null}
      <div className="kv">
        <span>shell</span>
        <span>canopy v{CANOPY_VERSION}</span>
      </div>
      <div className="kv">
        <span>os</span>
        <span>{stats.os_name}</span>
      </div>
    </>
  );
};

export const PowerPlanPane: React.FC = () => {
  const a = useActions();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [mode, setMode] = useState<PowerModeState | null>(null);
  usePoll(visible, 5000, async () => setMode(await getPowerMode()));
  const saver = Boolean(mode?.is_power_saver);

  const choose = async (wantSaver: boolean) => {
    if (!mode || wantSaver === saver) return;
    try {
      const res = await togglePowerSaver();
      a.toast(res.is_power_saver ? 'power plan → saver' : 'power plan → balanced', '⚡');
    } catch (err) {
      console.warn('[tiling] power plan change failed', err);
      a.toast('could not change the power plan', '!');
    }
    setMode(await getPowerMode());
  };

  return (
    <div className="col gap6" ref={ref}>
      <Tgl
        radio
        on={mode !== null && saver}
        label="saver"
        hint="battery saver"
        onToggle={() => void choose(true)}
      />
      <Tgl
        radio
        on={mode !== null && !saver}
        label="balanced"
        hint="default"
        onToggle={() => void choose(false)}
      />
      <div className="dim" style={{ fontSize: 11, padding: '0 4px' }}>
        active scheme: {mode?.active_scheme ?? '—'}
      </div>
    </div>
  );
};
