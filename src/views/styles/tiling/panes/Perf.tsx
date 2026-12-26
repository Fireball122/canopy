import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import {
  FPS_IDLE_STATE,
  type FpsState,
  getFpsState,
  restartElevated,
  setFpsTracking,
} from '../../../../services/hostBridge';
import { drawCpu, drawGpu, drawMem, drawNet } from '../charts';
import { useActions, useData, useMeta } from '../context';
import { LiveCanvas, levelOf, Meter, Segs } from '../ui';
import { sparkline } from '../wx';
import { useVisible } from './shared';

function rate(kbps: number): { v: string; u: string } {
  const k = Number.isFinite(kbps) && kbps > 0 ? kbps : 0;
  return k >= 1024 ? { v: (k / 1024).toFixed(1), u: 'MB/s' } : { v: k.toFixed(1), u: 'KB/s' };
}

const rawPct = (kbps: number): number =>
  Math.min(100, Math.max(kbps > 0 ? 6 : 0, Math.round((Math.log10(kbps + 1) / 5) * 100)));

export const CpuPane: React.FC = () => {
  const { stats } = useData();
  const cores = stats.core_usages;
  return (
    <div className="col" style={{ height: '100%' }}>
      <div className="stat">
        <span className="big">{Math.round(stats.cpu_usage)}</span>
        <span className="u">%</span>
        <div className="r">
          <span>{stats.cpu_temp_c != null ? `${Math.round(stats.cpu_temp_c)}°C` : '—'}</span>
          <br />
          <span className="dim">
            {stats.cpu_name ? `${stats.cpu_name.slice(0, 22)} · ` : ''}
            {cores.length}T
          </span>
        </div>
      </div>
      <div className="cvw" style={{ margin: '4px 0' }}>
        <LiveCanvas draw={drawCpu} label="CPU history" series={(h) => [h.cpu]} />
      </div>
      <div className="cores">
        {cores.map((v, i) => {
          const c = Math.max(0, Math.min(100, v));
          return (
            <div key={i} className={`core${i >= 8 ? ' zoom-only' : ''}`}>
              c{i}
              <Meter thin pct={c} lv={levelOf(c)} />
              <b>{Math.round(c)}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const MemPane: React.FC = () => {
  const { stats } = useData();
  return (
    <div className="col" style={{ height: '100%' }}>
      <div className="stat">
        <span className="big">{stats.ram_used_gb.toFixed(1)}</span>
        <span className="u">GiB</span>
        <div className="r">
          <span>{Math.round(stats.ram_usage)}%</span>
          <br />
          <span className="dim">of {Math.round(stats.ram_total_gb)} GiB</span>
        </div>
      </div>
      <div className="cvw" style={{ margin: '4px 0' }}>
        <LiveCanvas draw={drawMem} label="Memory history" series={(h) => [h.ram]} />
      </div>
      <Meter pct={stats.ram_usage} lv={levelOf(stats.ram_usage)} />
    </div>
  );
};

export const GpuPane: React.FC = () => {
  const { stats } = useData();
  const usage = stats.gpu_usage;
  return (
    <div className="col" style={{ height: '100%' }}>
      <div className="stat">
        <span className="big">{usage != null ? Math.round(usage) : 'n/a'}</span>
        {usage != null ? <span className="u">%</span> : null}
        <div className="r">
          <span>{stats.gpu_temp_c != null ? `${Math.round(stats.gpu_temp_c)}°C` : '—'}</span>
          <br />
          <span className="dim">
            {stats.gpu_name ? stats.gpu_name.replace(/^NVIDIA |^AMD /, '').slice(0, 20) : 'gpu'}
          </span>
        </div>
      </div>
      <div className="cvw" style={{ margin: '4px 0' }}>
        <LiveCanvas draw={drawGpu} label="GPU history" series={(h) => [h.gpu]} />
      </div>
      <Meter pct={usage ?? 0} lv={levelOf(usage ?? 0)} color="var(--blue)" />
    </div>
  );
};

export const ProcsPane: React.FC = () => {
  const { stats } = useData();
  const rows = useMemo(
    () => [...stats.top_processes].sort((a, b) => (b.cpu_usage ?? -1) - (a.cpu_usage ?? -1)),
    [stats.top_processes],
  );
  return (
    <table className="ptab">
      <thead>
        <tr>
          <th>pid</th>
          <th>name</th>
          <th>cpu%</th>
          <th>mem</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={`${p.pid}-${p.name}`} className={(p.cpu_usage ?? 0) > 10 ? 'hot' : undefined}>
            <td>{p.pid}</td>
            <td title={p.name}>{p.name}</td>
            <td className="c-cpu">{p.cpu_usage?.toFixed(1) ?? '–'}</td>
            <td>
              {p.memory_mb >= 1000
                ? `${(p.memory_mb / 1024).toFixed(1)}G`
                : `${Math.round(p.memory_mb)}M`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export const NetPane: React.FC = () => {
  const { stats } = useData();
  const { prefs } = useMeta();
  const a = useActions();
  const d = rate(stats.net_down_kbps);
  const u = rate(stats.net_up_kbps);
  const graph = prefs.netmode === 'graph';
  return (
    <div className="col" style={{ height: '100%', gap: 4 }}>
      <div className="row">
        <div className="netrow">
          <span className="big d">
            ↓ <span>{d.v}</span>
            <span className="dim" style={{ fontSize: 11 }}>
              {' '}
              {d.u}
            </span>
          </span>
          <span className="big u">
            ↑ <span>{u.v}</span>
            <span className="dim" style={{ fontSize: 11 }}>
              {' '}
              {u.u}
            </span>
          </span>
        </div>
        <div className="sp" />
        <Segs
          name="netmode"
          value={prefs.netmode}
          options={[{ value: 'bars' }, { value: 'graph' }]}
          onChange={(v) => a.setPref('netmode', v)}
        />
      </div>
      {graph ? (
        <div className="cvw">
          <LiveCanvas
            draw={drawNet}
            label="Network throughput history"
            series={(h) => [h.down, h.up]}
          />
        </div>
      ) : (
        <div className="col f1" style={{ gap: 6, justifyContent: 'center' }}>
          <div className="row">
            <span className="d" style={{ width: 12, color: 'var(--blue)' }}>
              ↓
            </span>
            <Meter className="f1" pct={rawPct(stats.net_down_kbps)} color="var(--blue)" />
          </div>
          <div className="row">
            <span className="u" style={{ width: 12, color: 'var(--peach)' }}>
              ↑
            </span>
            <Meter className="f1" pct={rawPct(stats.net_up_kbps)} color="var(--peach)" />
          </div>
        </div>
      )}
    </div>
  );
};

export const DiskPane: React.FC = () => {
  const { stats } = useData();
  const pct = stats.disk_usage;
  return (
    <div className="disk">
      <div className="row">
        <span>disk</span>
        <span className="dim f1">
          {stats.disk_used_gb.toFixed(0)}/{stats.disk_total_gb.toFixed(0)} GB
        </span>
        <span>{Math.round(pct)}%</span>
      </div>
      <Meter pct={pct} lv={pct > 85 ? 2 : pct > 70 ? 1 : 0} />
    </div>
  );
};

/* ── fps (real frame rate of the foreground game, ETW present events on the host) ── */
const FPS_POLL_MS = 1000;

/** Tracks FPS only while the pane is on screen in an open panel; the host trace is free while off. */
function useFps(): [React.RefObject<HTMLDivElement>, FpsState] {
  const panelOpen = usePanelOpen();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const running = panelOpen && visible;
  const [state, setState] = useState<FpsState>(FPS_IDLE_STATE);
  useEffect(() => {
    if (!running) return;
    let cancelled = false;
    const poll = () => {
      getFpsState()
        .then((next) => {
          if (!cancelled) setState(next);
        })
        .catch((err: unknown) => {
          console.warn('[tiling] could not read FPS state', err);
          if (!cancelled)
            setState({ ...FPS_IDLE_STATE, status: 'error', message: 'could not read fps' });
        });
    };
    setFpsTracking(true)
      .then(poll)
      .catch((err: unknown) => {
        console.warn('[tiling] could not start FPS tracking', err);
        if (!cancelled)
          setState({ ...FPS_IDLE_STATE, status: 'error', message: 'could not start fps' });
      });
    const id = window.setInterval(poll, FPS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      setFpsTracking(false).catch((err: unknown) =>
        console.warn('[tiling] could not stop FPS tracking', err),
      );
    };
  }, [running]);
  return [ref, running ? state : FPS_IDLE_STATE];
}

export const FpsPane: React.FC = () => {
  const a = useActions();
  const [ref, s] = useFps();
  const elevate = () => {
    void restartElevated()
      .then((r) => {
        if (!r.success) a.toast(r.cancelled ? 'elevation cancelled' : r.message, '!');
      })
      .catch((err: unknown) => {
        console.warn('[tiling] restart elevated failed', err);
        a.toast('could not restart as administrator', '!');
      });
  };
  let body: React.ReactNode;
  if (s.status === 'ok') {
    body = (
      <>
        <div className="stat">
          <span className="big">{Math.round(s.fps)}</span>
          <span className="u">fps</span>
          <div className="r">
            <span>{s.frame_time_ms.toFixed(1)} ms</span>
            <br />
            <span className="dim">{s.game ?? 'game'}</span>
          </div>
        </div>
        <div className="fps-sub">
          <span className="acc" style={{ letterSpacing: 1 }}>
            {sparkline(s.history.slice(-24))}
          </span>
          <span className="dim">
            avg {Math.round(s.avg_fps)} · 1% {Math.round(s.low_1_fps)} · 0.1%{' '}
            {Math.round(s.low_01_fps)}
          </span>
        </div>
      </>
    );
  } else if (s.status === 'needs_admin') {
    body = (
      <div className="fps-msg">
        <span className="dim">{s.message ?? 'fps capture needs administrator rights'}</span>
        <button type="button" tabIndex={-1} className="kb it" onClick={elevate}>
          restart as admin
        </button>
      </div>
    );
  } else if (s.status === 'error') {
    body = (
      <div className="fps-msg">
        <span className="bad">{s.message ?? 'fps unavailable'}</span>
      </div>
    );
  } else {
    body = (
      <div className="fps-msg">
        <span className="dim">idle — launch a game to measure fps</span>
      </div>
    );
  }
  return (
    <div className="col fps" ref={ref}>
      {body}
    </div>
  );
};
