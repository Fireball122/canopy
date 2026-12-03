import { useEffect, useState } from 'react';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import {
  FPS_IDLE_STATE,
  type FpsState,
  getFpsState,
  restartElevated,
  setFpsTracking,
} from '../../../../services/hostBridge';
import { Icon } from '../icons';
import { useToast } from '../toast';
import { Chip, Hd, useViewActive } from '../ui';

const POLL_MS = 1000;

/**
 * Real FPS from the host (ETW present events). The trace runs only while this card is mounted on
 * the visible dashboard of an open panel: tracking is enabled on mount/open and disabled again on
 * unmount/close, and the state is polled once a second in between.
 */
function useFpsState(): FpsState {
  const panelOpen = usePanelOpen();
  const viewActive = useViewActive();
  const running = panelOpen && viewActive;
  const [state, setState] = useState<FpsState>(FPS_IDLE_STATE);

  useEffect(() => {
    if (!running) return;
    let cancelled = false;
    const poll = () => {
      getFpsState()
        .then((next) => {
          if (!cancelled) setState(next);
        })
        .catch((error: unknown) => {
          console.warn('[bento] could not read FPS state', error);
          if (!cancelled) {
            setState({ ...FPS_IDLE_STATE, status: 'error', message: 'Could not read FPS data' });
          }
        });
    };
    setFpsTracking(true)
      .then(poll)
      .catch((error: unknown) => {
        console.warn('[bento] could not start FPS tracking', error);
        if (!cancelled) {
          setState({ ...FPS_IDLE_STATE, status: 'error', message: 'Could not start FPS tracking' });
        }
      });
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      setFpsTracking(false).catch((error: unknown) =>
        console.warn('[bento] could not stop FPS tracking', error),
      );
    };
  }, [running]);

  return running ? state : FPS_IDLE_STATE;
}

const SPARK_W = 100;
const SPARK_H = 32;

/** Line + area chart of the measured FPS samples; nothing is drawn without samples. */
function FpsSpark({ history, className }: { history: readonly number[]; className?: string }) {
  if (history.length < 2)
    return <div className={className ? `fp-spark ${className}` : 'fp-spark'} />;
  const peak = Math.max(...history, 1) * 1.1;
  const step = SPARK_W / (history.length - 1);
  const points = history.map((v, i) => {
    const x = i * step;
    const y = SPARK_H - 2 - (Math.min(Math.max(v, 0), peak) / peak) * (SPARK_H - 4);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const line = `M${points.join(' L')}`;
  const area = `${line} L${SPARK_W},${SPARK_H} L0,${SPARK_H} Z`;
  return (
    <svg
      className={className ? `fp-spark ${className}` : 'fp-spark'}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className="fp-area" d={area} />
      <path className="fp-line" d={line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function whole(value: number): string {
  return String(Math.round(value));
}

export function FpsWidget() {
  const state = useFpsState();
  const toast = useToast();
  const [restarting, setRestarting] = useState(false);

  const enableAdmin = () => {
    setRestarting(true);
    restartElevated()
      .then((result) => {
        if (!result.success) {
          setRestarting(false);
          if (!result.cancelled) toast(result.message);
        }
      })
      .catch((error: unknown) => {
        console.warn('[bento] could not restart as administrator', error);
        setRestarting(false);
        toast('Could not restart as administrator');
      });
  };

  if (state.status === 'needs_admin') {
    return (
      <>
        <Hd icon="gamepad" label="FPS" />
        <div className="fp-note">
          <span>Real FPS needs administrator rights to read GPU frame events.</span>
          <button type="button" className="btn pri" onClick={enableAdmin} disabled={restarting}>
            <Icon name="lock" />
            Enable (restart as admin)
          </button>
        </div>
      </>
    );
  }

  if (state.status === 'error') {
    return (
      <>
        <Hd icon="gamepad" label="FPS" />
        <div className="fp-note">
          <span>{state.message ?? 'FPS tracking failed'}</span>
        </div>
      </>
    );
  }

  if (state.status === 'idle') {
    return (
      <>
        <Hd icon="gamepad" label="FPS" />
        <div className="fp fp-idle">
          <div className="big fp-big">—</div>
          <span className="fp-sub">No game running</span>
        </div>
      </>
    );
  }

  return (
    <>
      <Hd
        icon="gamepad"
        label="FPS"
        spClass="v-ML"
        sp={
          <Chip ac className="fp-game">
            {state.game ?? 'Game'}
          </Chip>
        }
      />
      <div className="fp">
        <div className="fp-head">
          <div className="big fp-big">
            <span>{whole(state.fps)}</span>
            <small>FPS</small>
          </div>
          <FpsSpark history={state.history} className="v-ML" />
          <span className="fp-name v-S">{state.game ?? 'Game'}</span>
        </div>
        <div className="fp-det">
          <div>
            <span>1% low</span>
            <b>{whole(state.low_1_fps)}</b>
          </div>
          <div className="v-ML">
            <span>0.1% low</span>
            <b>{whole(state.low_01_fps)}</b>
          </div>
          <div>
            <span>Frametime</span>
            <b>{state.frame_time_ms.toFixed(1)} ms</b>
          </div>
          <div className="v-L">
            <span>Average</span>
            <b>{whole(state.avg_fps)}</b>
          </div>
        </div>
      </div>
    </>
  );
}
