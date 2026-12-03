import { useCallback, useEffect, useState } from 'react';
import {
  type BluetoothState,
  connectBluetoothDevice,
  connectWifi,
  disconnectBluetoothDevice,
  getBluetoothState,
  getNetworkAdapters,
  getWifiState,
  type NetworkAdapterInfo,
  setBluetoothEnabled,
  setWifiEnabled,
  type WifiState,
} from '../../../../services/hostBridge';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { type CssVars, warn } from '../model';

interface SceneProps {
  active: boolean;
}

const SIG_HEIGHTS = [5, 8, 11, 14];

const Signal = ({ bars }: { bars: number }) => (
  <span className="sig" aria-hidden="true">
    {SIG_HEIGHTS.map((h, i) => (
      <i key={h} style={{ height: h }} className={i < bars ? 'f' : undefined} />
    ))}
  </span>
);

export const ConnectScene = ({ active }: SceneProps) => {
  const { data, mode, notify } = useIsland();
  const [wifi, setWifi] = useState<WifiState | null>(null);
  const [bt, setBt] = useState<BluetoothState | null>(null);
  const [adapters, setAdapters] = useState<NetworkAdapterInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const visible = active && mode === 'full';

  const refresh = useCallback(async () => {
    try {
      const [w, b, a] = await Promise.all([
        getWifiState(),
        getBluetoothState(),
        getNetworkAdapters(),
      ]);
      setWifi(w);
      setBt(b);
      setAdapters(a);
    } catch (err) {
      warn('connectivity state unavailable', err);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    void refresh();
    const id = window.setInterval(() => void refresh(), 6000);
    return () => window.clearInterval(id);
  }, [visible, refresh]);

  const toggleWifi = async () => {
    if (!wifi) return;
    setWifi({ ...wifi, enabled: !wifi.enabled });
    try {
      await setWifiEnabled(!wifi.enabled);
    } catch (err) {
      warn('could not toggle Wi-Fi', err);
    }
    window.setTimeout(() => void refresh(), 900);
  };

  const toggleBluetooth = async () => {
    if (!bt) return;
    setBt({ ...bt, enabled: !bt.enabled });
    try {
      await setBluetoothEnabled(!bt.enabled);
    } catch (err) {
      warn('could not toggle Bluetooth', err);
    }
    window.setTimeout(() => void refresh(), 900);
  };

  const joinNetwork = async (ssid: string) => {
    if (busy) return;
    setBusy(`wifi:${ssid}`);
    try {
      await connectWifi(ssid);
      notify({
        type: 'info',
        title: 'Connected',
        sub: ssid,
        tag: 'Wi-Fi',
        color: '#6cb4d6',
        icon: 'wifi',
      });
    } catch (err) {
      warn(`could not join ${ssid}`, err);
    }
    await refresh();
    setBusy(null);
  };

  const flipDevice = async (id: string, connected: boolean, name: string) => {
    if (busy) return;
    setBusy(`bt:${id}`);
    try {
      const res = connected
        ? await disconnectBluetoothDevice(id)
        : await connectBluetoothDevice(id);
      if (!res.success) {
        notify({
          type: 'info',
          title: `Couldn't ${connected ? 'disconnect' : 'connect'}`,
          sub: res.message ?? name,
          tag: 'Bluetooth',
          color: '#e0524f',
          icon: 'bluetooth',
        });
      }
    } catch (err) {
      warn(`bluetooth action on ${name} failed`, err);
    }
    await refresh();
    setBusy(null);
  };

  const ssid = wifi?.connected ? (wifi.ssid ?? 'Connected') : null;
  const saved = (wifi?.profiles ?? []).filter((p) => p !== ssid);
  const bars = Math.min(4, Math.max(1, Math.ceil((wifi?.signal ?? 0) / 25)));
  const devices = [...(bt?.devices ?? [])].sort(
    (a, b) => Number(b.connected) - Number(a.connected),
  );
  const link =
    adapters.find((a) => a.is_connected && a.type === 'wifi') ??
    adapters.find((a) => a.is_connected);
  const online = Boolean(wifi?.connected) || adapters.some((a) => a.is_connected);
  const battery = data.battery;
  const batteryStyle: CssVars = { '--b': `${battery?.percent ?? 100}%` };

  return (
    <div className="cn">
      <div className="card cn-card">
        <div className="cn-h">
          <div className="eyebrow">
            <Icon name="wifi" size={14} />
            Wi-Fi
          </div>
          <button
            type="button"
            className="tg"
            aria-label="Wi-Fi"
            aria-pressed={wifi?.enabled ?? false}
            onClick={() => void toggleWifi()}
          />
        </div>
        <div className="cn-list">
          {!wifi?.enabled ? (
            <div className="empty" style={{ padding: '40px 0' }}>
              <Icon name="wifi" size={26} />
              Wi-Fi is off
            </div>
          ) : (
            <>
              {ssid && (
                <div className="cn-row on">
                  <Signal bars={bars} />
                  <div className="rt">
                    <b>{ssid}</b>
                    <span>Connected{wifi?.band ? ` · ${wifi.band}` : ''}</span>
                  </div>
                </div>
              )}
              {saved.map((name) => (
                <button
                  type="button"
                  key={name}
                  className="cn-row"
                  disabled={busy !== null}
                  onClick={() => void joinNetwork(name)}
                >
                  {busy === `wifi:${name}` ? (
                    <Icon name="refresh" size={14} className="spin" />
                  ) : (
                    <Signal bars={0} />
                  )}
                  <div className="rt">
                    <b>{name}</b>
                    <span>Saved network</span>
                  </div>
                  <Icon name="lock" size={13} className="lk" />
                </button>
              ))}
              {!ssid && saved.length === 0 && (
                <div className="empty" style={{ padding: '40px 0' }}>
                  <Icon name="wifi" size={26} />
                  No saved networks
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="card cn-card">
        <div className="cn-h">
          <div className="eyebrow">
            <Icon name="bluetooth" size={14} />
            Bluetooth
          </div>
          <button
            type="button"
            className="tg"
            aria-label="Bluetooth"
            aria-pressed={bt?.enabled ?? false}
            onClick={() => void toggleBluetooth()}
          />
        </div>
        <div className="cn-list">
          {!bt?.enabled ? (
            <div className="empty" style={{ padding: '40px 0' }}>
              <Icon name="bluetooth" size={26} />
              Bluetooth is off
            </div>
          ) : devices.length === 0 ? (
            <div className="empty" style={{ padding: '40px 0' }}>
              <Icon name="bluetooth" size={26} />
              No paired devices
            </div>
          ) : (
            devices.map((d) => (
              <button
                type="button"
                key={d.id}
                className={`cn-row${d.connected ? ' on' : ''}`}
                disabled={busy !== null}
                onClick={() => void flipDevice(d.id, d.connected, d.name)}
              >
                {busy === `bt:${d.id}` ? (
                  <Icon name="refresh" size={14} className="spin" />
                ) : (
                  <Icon name={d.is_audio ? 'headphones' : 'bluetooth'} size={18} />
                )}
                <div className="rt">
                  <b>{d.name}</b>
                  <span>{d.connected ? 'Connected' : 'Paired'}</span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="card cn-stat">
        <div>
          <small>Status</small>
          <b className={online ? 'ok' : undefined}>{online ? '● Online' : '○ Offline'}</b>
        </div>
        <div>
          <small>Local IP</small>
          <b className="mono" style={{ fontSize: 13 }}>
            {link?.ip_address || '—'}
          </b>
        </div>
        <div>
          <small>Link</small>
          <b>{link && link.speed_mbps > 0 ? `${link.speed_mbps} Mbps` : '—'}</b>
        </div>
        <div>
          <small>Battery</small>
          <b style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {battery?.has_battery ? (
              <>
                <span className="battery" style={batteryStyle}>
                  <i />
                </span>
                {Math.round(battery.percent)}%{battery.charging && <Icon name="zap" size={13} />}
              </>
            ) : battery ? (
              <>
                <Icon name="zap" size={13} />
                AC power
              </>
            ) : (
              '—'
            )}
          </b>
        </div>
      </div>
    </div>
  );
};
