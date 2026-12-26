import type React from 'react';
import { useState } from 'react';
import { useConfirmClick } from '../../../../hooks/useConfirmClick';
import {
  addAndConnectWifi,
  type BluetoothState,
  connectBluetoothDevice,
  connectWifi,
  deleteWifiProfile,
  disconnectBluetoothDevice,
  disconnectWifi,
  getBluetoothState,
  getHotspotState,
  getNetworkAdapters,
  getWifiState,
  type HotspotState,
  type NetworkAdapterInfo,
  setBluetoothEnabled,
  setHotspotConfig,
  setWifiEnabled,
  toggleHotspot,
  type WifiState,
} from '../../../../services/hostBridge';
import { drawNet } from '../charts';
import { useActions } from '../context';
import { LiveCanvas, Tgl } from '../ui';
import { usePoll, useVisible } from './shared';

const bars = (signal: number): string => '▂▄▆█'.slice(0, Math.ceil(signal / 25)).padEnd(4, '·');
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export const WifiPane: React.FC = () => {
  const a = useActions();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [state, setState] = useState<WifiState | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ssid, setSsid] = useState('');
  const [pass, setPass] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const confirmClick = useConfirmClick();
  const refresh = async () => setState(await getWifiState());
  usePoll(visible, 5000, refresh);

  /** Runs one host action at a time, surfaces failures as a toast and always re-reads the state. */
  const run = async (what: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      console.warn(`[tiling] ${what} failed`, err);
      a.toast(`${what} failed: ${errText(err)}`, '!');
    } finally {
      setBusy(false);
    }
    await refresh().catch((err: unknown) => console.warn('[tiling] wifi refresh failed', err));
  };

  const toggle = () =>
    state &&
    run('wi-fi radio', async () => {
      const next = !state.enabled;
      const ok = await setWifiEnabled(next);
      a.toast(
        ok ? `wi-fi ${next ? 'on' : 'off'}` : `could not turn wi-fi ${next ? 'on' : 'off'}`,
        '⌁',
      );
    });
  const choose = (name: string) =>
    run('wi-fi connect', async () => {
      if (state?.connected && state.ssid === name) {
        await disconnectWifi();
        a.toast(`disconnected from ${name}`, '⌁');
        return;
      }
      a.toast(`connecting to ${name}…`, '⌁');
      if (!(await connectWifi(name))) {
        a.toast(`could not connect to ${name}`, '!');
        return;
      }
      await wait(1500);
      const now = await getWifiState();
      setState(now);
      a.toast(
        now.connected && now.ssid === name
          ? `connected to ${name}`
          : `not connected to ${name} yet`,
        now.connected && now.ssid === name ? '⌁' : '!',
      );
    });
  const forget = async (name: string) => {
    if (!confirmClick(name)) {
      a.toast(`click again to forget ${name}`, '!');
      return;
    }
    await run('forget network', async () => {
      await deleteWifiProfile(name);
      a.toast(`forgot ${name}`, '⌁');
    });
  };
  const join = () => {
    const clean = ssid.trim();
    if (!clean) {
      setFormError('enter a network name');
      return;
    }
    setFormError(null);
    void run('wi-fi join', async () => {
      a.toast(`connecting to ${clean}…`, '⌁');
      const res = await addAndConnectWifi(clean, pass);
      if (res.success) {
        a.toast(`connected to ${clean}`, '⌁');
        setAdding(false);
        setSsid('');
        setPass('');
      } else {
        setFormError(res.message || 'connection failed');
      }
    });
  };

  const profiles = state?.profiles ?? [];
  const current = state?.connected ? state.ssid : undefined;
  const ordered = current ? [current, ...profiles.filter((p) => p !== current)] : profiles;
  return (
    <div ref={ref}>
      <Tgl on={Boolean(state?.enabled)} label="wi-fi radio" onToggle={() => void toggle()} />
      <div className="hr" />
      {state === null ? <div className="empty">reading wi-fi state…</div> : null}
      {state && !state.enabled ? <div className="empty">radio is off</div> : null}
      {state?.enabled
        ? ordered.map((name) => {
            const on = name === current;
            return (
              <div key={name} className={`net-li h it${on ? ' on' : ''}`}>
                <button
                  type="button"
                  tabIndex={-1}
                  className="net-hit"
                  data-hit=""
                  disabled={busy}
                  aria-label={on ? `Disconnect from ${name}` : `Connect to ${name}`}
                  onClick={() => void choose(name)}
                />
                <span className="sig">{on ? bars(state.signal ?? 0) : '····'}</span>
                <span className="nm">{name}</span>
                <span className="dim">{on ? (state.band ?? '') : 'saved'}</span>
                <span className="dim">{on ? `${Math.round(state.signal ?? 0)}%` : '—'}</span>
                {on ? (
                  <span />
                ) : (
                  <button
                    type="button"
                    tabIndex={-1}
                    className="net-x"
                    disabled={busy}
                    title="forget this network"
                    aria-label={`Forget ${name}`}
                    onClick={() => void forget(name)}
                  >
                    ✗
                  </button>
                )}
              </div>
            );
          })
        : null}
      {state?.enabled && ordered.length === 0 ? (
        <div className="empty">no saved networks</div>
      ) : null}
      {state?.enabled ? (
        <>
          <div className="hr" />
          {adding ? (
            <form
              className="col gap4 netform"
              onSubmit={(e) => {
                e.preventDefault();
                join();
              }}
            >
              <div className="srch it">
                <span className="pr">ssid</span>
                <input
                  aria-label="Network name"
                  placeholder="network name"
                  spellCheck={false}
                  autoComplete="off"
                  value={ssid}
                  onChange={(e) => setSsid(e.currentTarget.value)}
                />
              </div>
              <div className="srch it">
                <span className="pr">pass</span>
                <input
                  aria-label="Network password"
                  type="password"
                  placeholder="password (blank = open)"
                  autoComplete="off"
                  value={pass}
                  onChange={(e) => setPass(e.currentTarget.value)}
                />
              </div>
              {formError ? <div className="bad">{formError}</div> : null}
              <div className="row">
                <button type="submit" tabIndex={-1} className="kb primary it" disabled={busy}>
                  {busy ? 'connecting…' : 'connect'}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  className="kb it"
                  onClick={() => {
                    setAdding(false);
                    setFormError(null);
                  }}
                >
                  cancel
                </button>
              </div>
            </form>
          ) : (
            <button type="button" tabIndex={-1} className="kb it" onClick={() => setAdding(true)}>
              + add network
            </button>
          )}
        </>
      ) : null}
    </div>
  );
};

export const BluetoothPane: React.FC = () => {
  const a = useActions();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [state, setState] = useState<BluetoothState | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = async () => setState(await getBluetoothState());
  usePoll(visible, 5000, refresh);

  const run = async (what: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      console.warn(`[tiling] ${what} failed`, err);
      a.toast(`${what} failed: ${errText(err)}`, '!');
    } finally {
      setBusy(false);
    }
    await refresh().catch((err: unknown) => console.warn('[tiling] bluetooth refresh failed', err));
  };

  const toggle = () =>
    state &&
    run('bluetooth radio', async () => {
      const next = !state.enabled;
      const ok = await setBluetoothEnabled(next);
      a.toast(
        ok ? `bluetooth ${next ? 'on' : 'off'}` : `could not turn bluetooth ${next ? 'on' : 'off'}`,
        'ᛒ',
      );
    });
  const choose = (id: string, name: string, connected: boolean) =>
    run('bluetooth device', async () => {
      const res = connected
        ? await disconnectBluetoothDevice(id)
        : await connectBluetoothDevice(id);
      a.toast(
        res.success
          ? `${connected ? 'disconnected' : 'connected'} ${name}`
          : (res.message ?? `failed: ${name}`),
        res.success ? 'ᛒ' : '!',
      );
    });

  return (
    <div ref={ref}>
      <Tgl on={Boolean(state?.enabled)} label="bluetooth radio" onToggle={() => void toggle()} />
      <div className="hr" />
      {state === null ? <div className="empty">reading bluetooth state…</div> : null}
      {state && !state.enabled ? <div className="empty">radio is off</div> : null}
      {state?.enabled
        ? state.devices.map((d) => (
            <button
              key={d.id}
              type="button"
              tabIndex={-1}
              disabled={busy}
              className={`net-li it${d.connected ? ' on' : ''}`}
              onClick={() => void choose(d.id, d.name, d.connected)}
            >
              <span className="sig">{d.is_audio ? '♫' : '▯'}</span>
              <span className="nm">{d.name}</span>
              <span className="dim">{d.connected ? 'connected' : 'paired'}</span>
              <span className="dim">
                {d.status && d.status !== 'OK' ? d.status.toLowerCase() : '—'}
              </span>
            </button>
          ))
        : null}
      {state?.enabled && state.devices.length === 0 ? (
        <div className="empty">no paired devices</div>
      ) : null}
      {state?.enabled && state.adapter_name ? (
        <div className="dim bt-foot">
          {state.adapter_name}
          {state.version ? ` · ${state.version}` : ''}
        </div>
      ) : null}
    </div>
  );
};

export const HotspotPane: React.FC = () => {
  const a = useActions();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [state, setState] = useState<HotspotState | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [ssid, setSsid] = useState('');
  const [pass, setPass] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const refresh = async () => setState(await getHotspotState());
  // Do not overwrite the form with a poll while it is open.
  usePoll(visible, 5000, async () => {
    if (!editing) await refresh();
  });

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await toggleHotspot();
      a.toast(
        res.success
          ? res.enabled
            ? `hotspot on${state?.ssid ? ` (${state.ssid})` : ''}`
            : 'hotspot off'
          : 'could not toggle hotspot',
        res.success ? '⌁' : '!',
      );
    } catch (err) {
      console.warn('[tiling] hotspot toggle failed', err);
      a.toast(`hotspot toggle failed: ${errText(err)}`, '!');
    } finally {
      setBusy(false);
    }
    await wait(800);
    await refresh().catch((err: unknown) => console.warn('[tiling] hotspot refresh failed', err));
  };
  const openEdit = () => {
    setSsid(state?.ssid ?? '');
    setPass(state?.passphrase ?? '');
    setFormError(null);
    setEditing(true);
  };
  const save = async () => {
    const clean = ssid.trim();
    if (!clean || clean.length > 32) {
      setFormError('name must be 1–32 characters');
      return;
    }
    if (pass.length < 8 || pass.length > 64) {
      setFormError('password must be 8–64 characters');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const res = await setHotspotConfig(clean, pass);
      if (res.success) {
        a.toast(`hotspot renamed to ${clean}`, '⌁');
        setEditing(false);
        await refresh();
      } else {
        setFormError(res.reason || 'could not update hotspot');
      }
    } catch (err) {
      console.warn('[tiling] hotspot config failed', err);
      setFormError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  if (state !== null && !state.supported) {
    return (
      <div ref={ref} className="empty">
        mobile hotspot is not supported here
      </div>
    );
  }
  return (
    <div ref={ref}>
      <Tgl
        on={Boolean(state?.enabled)}
        label="mobile hotspot"
        hint={
          state?.enabled ? `${state.clients} client${state.clients === 1 ? '' : 's'}` : undefined
        }
        onToggle={() => void toggle()}
      />
      <div className="hr" />
      {state === null ? <div className="empty">reading hotspot state…</div> : null}
      {state && !editing ? (
        <>
          <div className="kv">
            <span>ssid</span>
            <span className="acc">{state.ssid || '—'}</span>
          </div>
          <div className="kv">
            <span>band</span>
            <span>{state.band || '—'}</span>
          </div>
          <div className="kv">
            <span>clients</span>
            <span>{state.clients}</span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            className="kb it"
            style={{ marginTop: 5 }}
            onClick={openEdit}
          >
            edit name / password
          </button>
        </>
      ) : null}
      {state && editing ? (
        <form
          className="col gap4 netform"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="srch it">
            <span className="pr">ssid</span>
            <input
              aria-label="Hotspot name"
              spellCheck={false}
              autoComplete="off"
              value={ssid}
              onChange={(e) => setSsid(e.currentTarget.value)}
            />
          </div>
          <div className="srch it">
            <span className="pr">pass</span>
            <input
              aria-label="Hotspot password"
              type="password"
              autoComplete="off"
              value={pass}
              onChange={(e) => setPass(e.currentTarget.value)}
            />
          </div>
          {formError ? <div className="bad">{formError}</div> : null}
          <div className="row">
            <button type="submit" tabIndex={-1} className="kb primary it" disabled={busy}>
              {busy ? 'saving…' : 'save'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              className="kb it"
              onClick={() => {
                setEditing(false);
                setFormError(null);
              }}
            >
              cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
};

export const InterfacePane: React.FC = () => {
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [wifi, setWifi] = useState<WifiState | null>(null);
  const [adapters, setAdapters] = useState<NetworkAdapterInfo[]>([]);
  usePoll(visible, 6000, async () => {
    const [w, ad] = await Promise.all([getWifiState(), getNetworkAdapters()]);
    setWifi(w);
    setAdapters(ad);
  });
  const active = adapters.find((x) => x.is_connected);
  return (
    <div className="conn-info" ref={ref}>
      <div className="col" style={{ minHeight: 0 }}>
        <div className="kv">
          <span>ssid</span>
          <span className="acc">{wifi?.connected ? (wifi.ssid ?? '—') : 'not connected'}</span>
        </div>
        <div className="kv">
          <span>ipv4</span>
          <span>{active?.ip_address ?? '—'}</span>
        </div>
        <div className="kv">
          <span>adapter</span>
          <span>{active?.name ?? '—'}</span>
        </div>
        <div className="kv">
          <span>link</span>
          <span>
            {active && active.speed_mbps > 0 ? `${active.speed_mbps} Mbps` : '—'}
            {wifi?.band ? ` · ${wifi.band}` : ''}
          </span>
        </div>
        <div className="kv">
          <span>bssid</span>
          <span>{wifi?.bssid ?? '—'}</span>
        </div>
        <div className="cvw" style={{ marginTop: 5 }}>
          <LiveCanvas draw={drawNet} label="Network throughput" series={(h) => [h.down, h.up]} />
        </div>
        <div className="row" style={{ fontSize: 11 }}>
          <span className="dim">throughput</span>
          <span className="f1" />
          <span className="dim">{wifi?.signal ? `signal ${Math.round(wifi.signal)}%` : ''}</span>
        </div>
      </div>
      <div className="col adapters">
        <div className="lbl">adapters</div>
        {adapters.length === 0 ? <div className="dim">none reported</div> : null}
        {adapters.map((ad) => (
          <div
            key={ad.id}
            className={`ad-row${ad.is_connected ? ' on' : ''}`}
            title={ad.description}
          >
            <span className="nm">{ad.name}</span>
            <span className="dim">{ad.type}</span>
            <span className="dim">{ad.is_connected ? ad.ip_address : ad.status}</span>
            <span className="dim">{ad.speed_mbps > 0 ? `${ad.speed_mbps}M` : '—'}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
