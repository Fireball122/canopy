import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import {
  type BatteryStatus,
  executePowerAction,
  type SystemStats,
  setDropdownOpen,
} from '../../../../services/hostBridge';
import { clamp } from '../color';
import { Ic, type IconName } from '../icons';
import { rise, type ToastFn } from '../shared';

type PowerAction = 'lock' | 'sleep' | 'hibernate' | 'signout' | 'restart' | 'shutdown';

interface TileSpec {
  action: PowerAction;
  icon: IconName;
  label: string;
  hint: string;
  hold: boolean;
}

const TILES: TileSpec[] = [
  { action: 'lock', icon: 'lock', label: 'Lock', hint: 'Win + L', hold: false },
  { action: 'sleep', icon: 'moon', label: 'Sleep', hint: 'Suspend', hold: false },
  { action: 'hibernate', icon: 'disk', label: 'Hibernate', hint: 'Save & off', hold: false },
  { action: 'signout', icon: 'logout', label: 'Sign out', hint: 'Hold', hold: true },
  { action: 'restart', icon: 'restart', label: 'Restart', hint: 'Hold', hold: true },
  { action: 'shutdown', icon: 'power', label: 'Shut down', hint: 'Hold', hold: true },
];

const HOLD_MS = 900;

const Tile: React.FC<{ spec: TileSpec; run: (spec: TileSpec) => void }> = ({ spec, run }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const raf = useRef(0);
  const panelOpen = usePanelOpen();

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    ref.current?.style.setProperty('--hold', '0');
  }, []);
  const start = () => {
    if (raf.current !== 0) return;
    const t0 = performance.now();
    const step = () => {
      const p = clamp((performance.now() - t0) / HOLD_MS);
      ref.current?.style.setProperty('--hold', p.toFixed(3));
      if (p >= 1) {
        stop();
        run(spec);
      } else {
        raf.current = requestAnimationFrame(step);
      }
    };
    raf.current = requestAnimationFrame(step);
  };

  // A hold must not survive the panel closing: the release never arrives and a resumed frame loop
  // would see the full hold time as elapsed.
  useEffect(() => {
    if (!panelOpen) stop();
    return () => cancelAnimationFrame(raf.current);
  }, [panelOpen, stop]);

  if (!spec.hold) {
    return (
      <button type="button" ref={ref} className="au-pw-t" onClick={() => run(spec)}>
        <Ic n={spec.icon} />
        <span>{spec.label}</span>
        <small>{spec.hint}</small>
      </button>
    );
  }
  return (
    <button
      type="button"
      ref={ref}
      className="au-pw-t"
      aria-label={`${spec.label} (hold to confirm)`}
      onPointerDown={(e) => {
        if (e.button === 0) start();
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={stop}
      onBlur={stop}
    >
      <Ic n={spec.icon} />
      <span>{spec.label}</span>
      <small>{spec.hint}</small>
    </button>
  );
};

export const Power: React.FC<{
  stats: SystemStats;
  battery: BatteryStatus | null;
  toast: ToastFn;
}> = ({ stats, battery, toast }) => {
  const run = async (spec: TileSpec) => {
    toast(`${spec.label}…`);
    try {
      if (spec.action !== 'lock') {
        await setDropdownOpen(false);
      }
      await executePowerAction(spec.action);
    } catch (err) {
      console.warn(`[aurora] power action ${spec.action} failed`, err);
      toast(`Could not ${spec.label.toLowerCase()}`);
    }
  };

  let source = battery ? 'AC power' : 'Power source unknown';
  if (battery?.has_battery) {
    source = `${battery.charging ? 'Charging' : 'On battery'} · ${Math.round(battery.percent)}%`;
  }

  return (
    <>
      <div className="au-p-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">Session</div>
          <h2 className="au-h-title">Power</h2>
        </div>
        <span className="au-muted au-small">Hold destructive actions to confirm</span>
      </div>
      <div className="au-pw au-rise" style={rise(1)}>
        {TILES.map((spec) => (
          <Tile key={spec.action} spec={spec} run={(s) => void run(s)} />
        ))}
      </div>
      <div className="au-pw-info au-rise" style={rise(2)}>
        <span>{source}</span>
        <i />
        <span>Up {stats.uptime_formatted.replace(/^up\s+/i, '') || '—'}</span>
        <i />
        <span>{stats.hostname}</span>
      </div>
    </>
  );
};
