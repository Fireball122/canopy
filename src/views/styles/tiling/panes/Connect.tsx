import type React from 'react';
import { useState } from 'react';
import {
  type BluetoothState,
  connectBluetoothDevice,
  connectWifi,
  disconnectBluetoothDevice,
  disconnectWifi,
  getBluetoothState,
  getNetworkAdapters,
  getWifiState,
  type NetworkAdapterInfo,
  setBluetoothEnabled,
  setWifiEnabled,
  type WifiState,
} from '../../../../services/hostBridge';
import { drawNet } from '../charts';
import { useActions } from '../context';
import { LiveCanvas, Tgl } from '../ui';
import { usePoll, useVisible } from './shared';

const bars = (signal: number): string => '▂▄▆█'.slice(0, Math.ceil(signal / 25)).padEnd(4, '·');

export const WifiPane: React.FC = () => {
  const a = useActions();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [state, setState] = useState<WifiState | null>(null);
  const refresh = async () => setState(await getWifiState());
  usePoll(visible, 5000, refresh);

  const toggle = async () => {
    if (!state) return;
    await setWifiEnabled(!state.enabled);
    a.toast(`wi-fi ${state.enabled ? 'off' : 'on'}`, '⌁');
    await refresh();
  };
  const choose = async (ssid: string) => {
    const connected = state?.connected && state.ssid === ssid;
    if (connected) {
      await disconnectWifi();
      a.toast(`disconnected from ${ssid}`, '⌁');
    } else {
      const ok = await connectWifi(ssid);
      a.toast(ok ? `connected to ${ssid}` : `could not connect to ${ssid}`, '⌁');
    }
    await refresh();
  };

  const profiles = state?.profiles ?? [];
  const current = state?.connected ? state.ssid : undefined;
  const ordered = current ? [current, ...profiles.filter((p) => p !== current)] : profiles;
  return (
    <div ref={ref}>
      <Tgl on={Boolean(state?.enabled)} label="wi-fi radio" onToggle={() => void toggle()} />
      <div className="hr" />
      {state && !state.enabled ? <div className="empty">radio is off</div> : null}
      {state?.enabled
        ? ordered.map((ssid) => {
            const on = ssid === current;
            return (
              <button
                key={ssid}
                type="button"
                tabIndex={-1}
                className={`net-li it${on ? ' on' : ''}`}
                onClick={() => void choose(ssid)}
              >
                <span className="sig">{on ? bars(state.signal ?? 0) : '····'}</span>
                <span className="nm">{ssid}</span>
                <span className="dim">{on ? (state.band ?? '') : 'saved'}</span>
                <span className="dim">{on ? `${Math.round(state.signal ?? 0)}%` : '—'}</span>
              </button>
            );
          })
        : null}
      {state?.enabled && ordered.length === 0 ? (
        <div className="empty">no saved networks</div>
      ) : null}
    </div>
  );
};

export const BluetoothPane: React.FC = () => {
  const a = useActions();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [state, setState] = useState<BluetoothState | null>(null);
  const refresh = async () => setState(await getBluetoothState());
  usePoll(visible, 5000, refresh);

  const toggle = async () => {
    if (!state) return;
    await setBluetoothEnabled(!state.enabled);
    a.toast(`bluetooth ${state.enabled ? 'off' : 'on'}`, 'ᛒ');
    await refresh();
  };
  const choose = async (id: string, name: string, connected: boolean) => {
    const res = connected ? await disconnectBluetoothDevice(id) : await connectBluetoothDevice(id);
    a.toast(
      res.success
        ? `${connected ? 'disconnected' : 'connected'} ${name}`
        : (res.message ?? `failed: ${name}`),
      'ᛒ',
    );
    await refresh();
  };

  return (
    <div ref={ref}>
      <Tgl on={Boolean(state?.enabled)} label="bluetooth radio" onToggle={() => void toggle()} />
      <div className="hr" />
      {state && !state.enabled ? <div className="empty">radio is off</div> : null}
      {state?.enabled
        ? state.devices.map((d) => (
            <button
              key={d.id}
              type="button"
              tabIndex={-1}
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
    <div className="col" style={{ height: '100%' }} ref={ref}>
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
      <div className="row" style={{ fontSize: 9 }}>
        <span className="dim">throughput</span>
        <span className="f1" />
        <span className="dim">{wifi?.signal ? `signal ${Math.round(wifi.signal)}%` : ''}</span>
      </div>
    </div>
  );
};
