import { useCallback, useEffect, useRef, useState } from 'react';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import {
  executePowerAction,
  getPowerMode,
  type PowerModeState,
  togglePowerSaver,
} from '../../../../services/hostBridge';
import { useIsland } from '../context';
import { Icon, type IconName } from '../icons';
import { type CssVars, warn } from '../model';
import { errText, reportFail, reportOk } from '../notices';

type PowerAction = Parameters<typeof executePowerAction>[0];

interface Tile {
  action: PowerAction;
  name: string;
  hint: string;
  icon: IconName;
  color: string;
}

const TILES: readonly Tile[] = [
  { action: 'lock', name: 'Lock', hint: 'Win + L', icon: 'lock', color: '#74a86c' },
  { action: 'sleep', name: 'Sleep', hint: 'Low power', icon: 'moon', color: '#6cb4d6' },
  {
    action: 'hibernate',
    name: 'Hibernate',
    hint: 'Save to disk',
    icon: 'snowflake',
    color: '#b69cff',
  },
  { action: 'signout', name: 'Sign out', hint: 'Keep PC on', icon: 'logout', color: '#e0af68' },
  { action: 'restart', name: 'Restart', hint: 'Apply updates', icon: 'restart', color: '#e07a5f' },
  { action: 'shutdown', name: 'Shut down', hint: 'Turn off', icon: 'power', color: '#e0524f' },
];

const HOLD_MS = 900;

export const PowerScene = () => {
  const { data, notify } = useIsland();
  const [holding, setHolding] = useState<PowerAction | null>(null);
  const [mode, setMode] = useState<PowerModeState | null>(null);
  const [switching, setSwitching] = useState(false);
  const timer = useRef(0);
  const panelOpen = usePanelOpen();

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    setHolding(null);
  }, []);

  const run = (tile: Tile) => {
    reportOk(notify, `${tile.name} confirmed`, tile.hint, 'Power', tile.icon);
    executePowerAction(tile.action)
      .then((ok) => {
        if (!ok)
          reportFail(notify, `${tile.name} failed`, 'Windows rejected the request', tile.icon);
      })
      .catch((err: unknown) => {
        warn(`power action ${tile.action} failed`, err);
        reportFail(notify, `${tile.name} failed`, errText(err), tile.icon);
      });
  };

  // Destructive actions need a deliberate press-and-hold.
  const begin = (tile: Tile) => {
    window.clearTimeout(timer.current);
    setHolding(tile.action);
    timer.current = window.setTimeout(() => {
      setHolding(null);
      run(tile);
    }, HOLD_MS);
  };

  // Also when the panel closes: the release never arrives, and a resumed timer would fire.
  useEffect(() => {
    if (!panelOpen) cancel();
    return () => window.clearTimeout(timer.current);
  }, [panelOpen, cancel]);

  useEffect(() => {
    let alive = true;
    getPowerMode()
      .then((state) => {
        if (alive) setMode(state);
      })
      .catch((err: unknown) => warn('power mode unavailable', err));
    return () => {
      alive = false;
    };
  }, []);

  const flipPlan = async () => {
    setSwitching(true);
    try {
      const res = await togglePowerSaver();
      if (!res.success) throw new Error('The host could not switch power plans');
      setMode(await getPowerMode());
      reportOk(
        notify,
        res.is_power_saver ? 'Power Saver' : 'Balanced performance',
        'Windows power plan',
        'Power',
        'zap',
      );
    } catch (err) {
      warn('could not switch power plan', err);
      reportFail(notify, "Couldn't change the power plan", errText(err), 'zap');
    } finally {
      setSwitching(false);
    }
  };

  const battery = data.battery;
  const stats = data.stats;

  return (
    <div className="pw-wrap">
      <div className="pw-row">
        {TILES.map((tile) => {
          const style: CssVars = { '--pc': tile.color };
          return (
            <button
              type="button"
              key={tile.action}
              className={`card pw${holding === tile.action ? ' holding' : ''}`}
              style={style}
              onPointerDown={(e) => {
                if (e.button === 0) begin(tile);
              }}
              onPointerUp={cancel}
              onPointerLeave={cancel}
              onPointerCancel={cancel}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) begin(tile);
              }}
              onKeyUp={(e) => {
                if (e.key === 'Enter' || e.key === ' ') cancel();
              }}
              onBlur={cancel}
              aria-label={`${tile.name}: hold to confirm`}
            >
              <i className="fillx" />
              <div className="pi">
                <Icon name={tile.icon} size={26} />
              </div>
              <b>{tile.name}</b>
              <span>Hold to confirm</span>
            </button>
          );
        })}
      </div>
      <div className="card pw-foot">
        <span>
          Up <b>{stats.uptime_formatted.replace(/^up\s+/i, '') || '—'}</b>
          {stats.os_name ? ` · ${stats.os_name}` : ''}
        </span>
        <button
          type="button"
          className="tchip"
          aria-pressed={mode?.is_power_saver ?? false}
          disabled={!mode || switching}
          title="Toggle the Windows power plan"
          onClick={() => void flipPlan()}
        >
          <Icon name="zap" size={13} />
          {mode?.is_power_saver ? 'Power saver' : (mode?.active_scheme ?? 'Power plan')}
        </button>
        <span>
          <Icon name="zap" size={12} />{' '}
          <b>
            {battery?.has_battery ? (battery.charging ? 'Charging' : 'On battery') : 'AC power'}
          </b>
          {battery?.has_battery ? ` · ${Math.round(battery.percent)}%` : ''}
        </span>
      </div>
    </div>
  );
};
