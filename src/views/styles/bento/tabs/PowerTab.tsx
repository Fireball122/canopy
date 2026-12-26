import { useCallback, useEffect, useRef, useState } from 'react';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import { executePowerAction, setDropdownOpen } from '../../../../services/hostBridge';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { useToast } from '../toast';

type PowerAction = 'lock' | 'sleep' | 'restart' | 'shutdown' | 'signout' | 'hibernate';

interface Tile {
  action: PowerAction;
  icon: IconName;
  name: string;
  sub: string;
  hold: boolean;
}

const HOLD_MS = 900;

export function PowerTab() {
  const toast = useToast();
  const username = useLive((p) => p.stats.username);
  const [holding, setHolding] = useState<PowerAction | null>(null);
  const timer = useRef(0);

  const panelOpen = usePanelOpen();

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    setHolding(null);
  }, []);

  // A hold must not survive the panel closing: the release never arrives, and a resumed timer
  // would fire the next time Canopy opens.
  useEffect(() => {
    if (!panelOpen) cancel();
    return () => window.clearTimeout(timer.current);
  }, [panelOpen, cancel]);

  const tiles: Tile[] = [
    { action: 'lock', icon: 'lock', name: 'Lock', sub: 'Win + L', hold: false },
    { action: 'sleep', icon: 'moon', name: 'Sleep', sub: 'Hold to confirm', hold: true },
    {
      action: 'signout',
      icon: 'logout',
      name: 'Sign out',
      sub: username || 'Hold to confirm',
      hold: true,
    },
    { action: 'restart', icon: 'refresh', name: 'Restart', sub: 'Hold to confirm', hold: true },
    { action: 'shutdown', icon: 'power', name: 'Shut down', sub: 'Hold to confirm', hold: true },
    { action: 'hibernate', icon: 'hdd', name: 'Hibernate', sub: 'Save to disk', hold: true },
  ];

  const run = (tile: Tile) => {
    if (tile.action !== 'lock') {
      setDropdownOpen(false).catch((error: unknown) =>
        console.warn('[bento] could not collapse the panel', error),
      );
    }
    executePowerAction(tile.action).catch((error: unknown) => {
      console.warn(`[bento] power action "${tile.action}" failed`, error);
      toast(`Could not ${tile.name.toLowerCase()}`, { icon: 'x' });
    });
  };

  const begin = (tile: Tile) => {
    if (!tile.hold) {
      run(tile);
      return;
    }
    window.clearTimeout(timer.current);
    setHolding(tile.action);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      setHolding(null);
      run(tile);
    }, HOLD_MS);
  };

  const end = (tile: Tile) => {
    if (!tile.hold) return;
    if (timer.current !== 0) {
      toast('Hold to confirm', { icon: 'lock', ms: 1400 });
    }
    cancel();
  };

  return (
    <div className="pw">
      {tiles.map((tile) => {
        return (
          <button
            key={tile.action}
            type="button"
            className={holding === tile.action ? 'card holding' : 'card'}
            onPointerDown={(e) => {
              if (e.button === 0) begin(tile);
            }}
            onPointerUp={() => end(tile)}
            onPointerLeave={() => end(tile)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) begin(tile);
            }}
            onKeyUp={() => end(tile)}
            onPointerCancel={cancel}
            onBlur={cancel}
          >
            <span className="ic">
              <Icon name={tile.icon} />
            </span>
            <b>{tile.name}</b>
            <small>{tile.sub}</small>
            <i className="hold" />
          </button>
        );
      })}
    </div>
  );
}
