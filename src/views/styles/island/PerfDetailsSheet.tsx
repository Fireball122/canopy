import { useEffect, useMemo, useState } from 'react';
import {
  FPS_IDLE_STATE,
  type FpsState,
  formatProcessCpu,
  getFpsState,
  restartElevated,
  setFpsTracking,
} from '../../../services/hostBridge';
import { useIsland } from './context';
import { Icon } from './icons';
import { clamp, warn } from './model';
import { errText, reportFail } from './notices';
import { Seg } from './Seg';
import { Sheet } from './Sheet';

type Tab = 'cores' | 'procs' | 'fps';
const TABS = [
  { value: 'cores', label: 'Cores' },
  { value: 'procs', label: 'Processes' },
  { value: 'fps', label: 'FPS' },
] as const;
const FPS_POLL_MS = 1000;

/** Real FPS from the host (ETW present events): the trace only runs while this tab is open. */
function useFps(running: boolean): FpsState {
  const [state, setState] = useState<FpsState>(FPS_IDLE_STATE);
  useEffect(() => {
    if (!running) return;
    let cancelled = false;
    const failed = (message: string) => {
      if (!cancelled) setState({ ...FPS_IDLE_STATE, status: 'error', message });
    };
    const poll = () => {
      getFpsState()
        .then((next) => {
          if (!cancelled) setState(next);
        })
        .catch((err: unknown) => {
          warn('could not read FPS state', err);
          failed('Could not read FPS data');
        });
    };
    setFpsTracking(true)
      .then(poll)
      .catch((err: unknown) => {
        warn('could not start FPS tracking', err);
        failed('Could not start FPS tracking');
      });
    const timer = window.setInterval(poll, FPS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      setFpsTracking(false).catch((err: unknown) => warn('could not stop FPS tracking', err));
    };
  }, [running]);
  return running ? state : FPS_IDLE_STATE;
}

const SPARK_W = 120;
const SPARK_H = 34;

const FpsSpark = ({ history }: { history: readonly number[] }) => {
  if (history.length < 2) return <svg className="fps-spark" aria-hidden="true" />;
  const peak = Math.max(...history, 1) * 1.1;
  const step = SPARK_W / (history.length - 1);
  const pts = history.map(
    (v, i) => `${(i * step).toFixed(1)},${(SPARK_H - (v / peak) * SPARK_H).toFixed(1)}`,
  );
  const line = `M${pts.join(' L')}`;
  return (
    <svg
      className="fps-spark"
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={`${line} L${SPARK_W},${SPARK_H} L0,${SPARK_H} Z`}
        fill="color-mix(in srgb,var(--accent) 22%,transparent)"
      />
      <path
        d={line}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

const whole = (n: number): string => String(Math.round(n));

const FpsPane = () => {
  const { notify } = useIsland();
  const state = useFps(true);
  const [restarting, setRestarting] = useState(false);

  const elevate = () => {
    setRestarting(true);
    restartElevated()
      .then((res) => {
        if (!res.success) {
          setRestarting(false);
          if (!res.cancelled) reportFail(notify, "Couldn't restart as administrator", res.message);
        }
      })
      .catch((err: unknown) => {
        setRestarting(false);
        reportFail(notify, "Couldn't restart as administrator", errText(err));
      });
  };

  if (state.status === 'needs_admin') {
    return (
      <div className="pd-note">
        <Icon name="lock" size={22} />
        <b>Real FPS needs administrator rights</b>
        <span>{state.message ?? 'Reading GPU frame events requires an elevated Canopy.'}</span>
        <button type="button" className="tchip pri" onClick={elevate} disabled={restarting}>
          Restart as administrator
        </button>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="pd-note">
        <Icon name="info" size={22} />
        <b>FPS tracking failed</b>
        <span>{state.message ?? 'The host could not measure frame rate.'}</span>
      </div>
    );
  }
  if (state.status === 'idle') {
    return (
      <div className="pd-note">
        <Icon name="gamepad" size={22} />
        <b>No game running</b>
        <span>Start a game and its frame rate shows up here.</span>
      </div>
    );
  }
  return (
    <div className="fps">
      <div className="fps-main">
        <div className="fps-big">
          {whole(state.fps)}
          <small>FPS</small>
        </div>
        <span className="fps-game">{state.game ?? 'Game'}</span>
      </div>
      <FpsSpark history={state.history} />
      <dl className="fps-det">
        <div>
          <dt>1% low</dt>
          <dd>{whole(state.low_1_fps)}</dd>
        </div>
        <div>
          <dt>0.1% low</dt>
          <dd>{whole(state.low_01_fps)}</dd>
        </div>
        <div>
          <dt>Frametime</dt>
          <dd>{state.frame_time_ms.toFixed(1)} ms</dd>
        </div>
        <div>
          <dt>Average</dt>
          <dd>{whole(state.avg_fps)}</dd>
        </div>
      </dl>
    </div>
  );
};

/** Per-core load, top processes and the FPS counter, in one sheet over the Performance scene. */
export const PerfDetailsSheet = ({ onClose }: { onClose: () => void }) => {
  const { data } = useIsland();
  const { stats } = data;
  const [tab, setTab] = useState<Tab>('cores');

  const cores = useMemo(
    () => (stats.core_usages ?? []).slice(0, 32).map((v) => clamp(Math.round(v), 0, 100)),
    [stats.core_usages],
  );
  const procs = useMemo(() => (stats.top_processes ?? []).slice(0, 8), [stats.top_processes]);

  return (
    <Sheet title="System details" icon="cpu" onClose={onClose} width={600}>
      <div className="pd">
        <div className="pd-top">
          <Seg label="Detail view" options={TABS} value={tab} onChange={setTab} />
          <span className="pd-sys">
            {[stats.cpu_name, stats.gpu_name].filter(Boolean).join(' · ') || 'This PC'}
          </span>
        </div>
        {tab === 'cores' &&
          (cores.length === 0 ? (
            <div className="pd-note">
              <Icon name="cpu" size={22} />
              <b>No per-core data</b>
              <span>The host did not report core usage.</span>
            </div>
          ) : (
            <div className="cores" role="list" aria-label="CPU cores">
              {cores.map((v, i) => (
                <div className="core" role="listitem" key={i} title={`Core ${i} · ${v}%`}>
                  <small>{i}</small>
                  <span className="core-bar">
                    <i
                      style={{ height: `${Math.max(3, v)}%` }}
                      className={v > 85 ? 'hot' : undefined}
                    />
                  </span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
          ))}
        {tab === 'procs' &&
          (procs.length === 0 ? (
            <div className="pd-note">
              <Icon name="activity" size={22} />
              <b>No process data</b>
              <span>The host did not report running processes.</span>
            </div>
          ) : (
            <table className="procs">
              <thead>
                <tr>
                  <th scope="col">Process</th>
                  <th scope="col">PID</th>
                  <th scope="col">CPU</th>
                  <th scope="col">Memory</th>
                </tr>
              </thead>
              <tbody>
                {procs.map((p) => (
                  <tr key={`${p.pid}-${p.name}`}>
                    <td>{p.name}</td>
                    <td>{p.pid}</td>
                    <td>{formatProcessCpu(p.cpu_usage)}</td>
                    <td>
                      {p.memory_mb >= 1024
                        ? `${(p.memory_mb / 1024).toFixed(1)} GB`
                        : `${Math.round(p.memory_mb)} MB`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {tab === 'fps' && <FpsPane />}
      </div>
    </Sheet>
  );
};
