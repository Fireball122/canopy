import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
import {
  type BluetoothState,
  connectBluetoothDevice,
  connectWifi,
  disconnectBluetoothDevice,
  getBluetoothState,
  getHotspotState,
  getPowerMode,
  getWifiState,
  type HotspotState,
  openExternalUrl,
  type PowerModeState,
  setBluetoothEnabled,
  setWifiEnabled,
  toggleHotspot,
  togglePowerSaver,
  type WifiState,
} from '../../../../services/hostBridge';
import { Ic } from '../icons';
import { Switch } from '../Slider';
import { rise, type ToastFn } from '../shared';

const SIGNAL_HEIGHTS = [5, 8, 11, 14];

const Signal: React.FC<{ percent: number }> = ({ percent }) => {
  const bars = percent <= 0 ? 0 : Math.min(4, Math.ceil(percent / 25));
  return (
    <span className="sig" role="img" aria-label={`Signal ${percent}%`}>
      {SIGNAL_HEIGHTS.map((h, i) => (
        <i key={h} className={i < bars ? 'on' : undefined} style={{ height: h }} />
      ))}
    </span>
  );
};

export const Connect: React.FC<{ toast: ToastFn }> = ({ toast }) => {
  const { settings } = useSettings();
  const open = usePanelOpen();
  const [wifi, setWifi] = useState<WifiState | null>(null);
  const [bt, setBt] = useState<BluetoothState | null>(null);
  const [hotspot, setHotspot] = useState<HotspotState | null>(null);
  const [power, setPower] = useState<PowerModeState | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [w, b, h, p] = await Promise.all([
        getWifiState(),
        getBluetoothState(),
        getHotspotState(),
        getPowerMode(),
      ]);
      setWifi(w);
      setBt(b);
      setHotspot(h);
      setPower(p);
    } catch (err) {
      console.warn('[aurora] could not read network state', err);
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    void refresh();
    const id = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(id);
  }, [open, refresh]);

  /** Runs a host action, surfaces failures as a toast, then re-reads the state shortly after. */
  const act = async (label: string, action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (err) {
      console.warn(`[aurora] ${label} failed`, err);
      toast(`${label} failed`);
    } finally {
      window.setTimeout(() => {
        setBusy(false);
        void refresh();
      }, 1200);
    }
  };

  const wifiOn = wifi?.enabled ?? false;
  const btOn = bt?.enabled ?? false;
  const profiles = (wifi?.profiles ?? []).filter((p) => p !== wifi?.ssid);
  const devices = [...(bt?.devices ?? [])].sort(
    (a, b) => Number(b.connected) - Number(a.connected),
  );
  const connectedDevices = devices.filter((d) => d.connected).length;
  const summaryParts: string[] = [];
  if (wifiOn && wifi?.connected) summaryParts.push(wifi.ssid || 'Wi-Fi connected');
  if (btOn && connectedDevices > 0) {
    summaryParts.push(`${connectedDevices} device${connectedDevices === 1 ? '' : 's'} connected`);
  }
  const summary = summaryParts.length > 0 ? summaryParts.join(' · ') : 'Nothing connected';

  return (
    <>
      <div className="au-p-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">Network &amp; devices</div>
          <h2 className="au-h-title">Connect</h2>
        </div>
        <span className="au-muted au-small au-cn-sum">{summary}</span>
      </div>

      <article className="au-card au-cn l au-rise" style={rise(1)}>
        <div className="au-cn-h">
          <div className="ttl">
            <Ic n="wifi" />
            Wi-Fi
          </div>
          <Switch
            on={wifiOn}
            label="Wi-Fi"
            onChange={(next) => {
              setWifi((prev) => (prev ? { ...prev, enabled: next } : prev));
              void act('Wi-Fi switch', async () => {
                await setWifiEnabled(next);
                toast(next ? 'Wi-Fi on' : 'Wi-Fi off');
              });
            }}
          />
        </div>
        <div className="au-cn-list au-scroll">
          {!wifiOn && <div className="au-mx-empty">Wi-Fi is off</div>}
          {wifiOn && wifi?.connected && (
            <div className="au-net-row cur">
              <div>
                <b>{wifi.ssid || 'Connected'}</b>
                <small>
                  Connected{wifi.band ? ` · ${wifi.band}` : ''}
                  {wifi.signal ? ` · ${Math.round(wifi.signal)}%` : ''}
                </small>
              </div>
              <Signal percent={wifi.signal ?? 0} />
            </div>
          )}
          {wifiOn &&
            profiles.map((ssid) => (
              <button
                key={ssid}
                type="button"
                className="au-net-row"
                onClick={() => {
                  toast(`Connecting to ${ssid}…`);
                  void act(`Connecting to ${ssid}`, () => connectWifi(ssid));
                }}
              >
                <div>
                  <b>{ssid}</b>
                  <small>Saved network</small>
                </div>
              </button>
            ))}
          {wifiOn && !wifi?.connected && profiles.length === 0 && (
            <div className="au-mx-empty">No saved networks</div>
          )}
        </div>
      </article>

      <article className="au-card au-cn r au-rise" style={rise(2)}>
        <div className="au-cn-h">
          <div className="ttl">
            <Ic n="bt" />
            Bluetooth
          </div>
          <Switch
            on={btOn}
            label="Bluetooth"
            onChange={(next) => {
              setBt((prev) => (prev ? { ...prev, enabled: next } : prev));
              void act('Bluetooth switch', async () => {
                await setBluetoothEnabled(next);
                toast(next ? 'Bluetooth on' : 'Bluetooth off');
              });
            }}
          />
        </div>
        <div className="au-cn-list au-scroll">
          {!btOn && <div className="au-mx-empty">Bluetooth is off</div>}
          {btOn && devices.length === 0 && <div className="au-mx-empty">No paired devices</div>}
          {btOn &&
            devices.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`au-net-row${d.connected ? ' cur' : ''}`}
                onClick={() => {
                  toast(d.connected ? `Disconnecting ${d.name}…` : `Connecting ${d.name}…`);
                  void act(d.connected ? `Disconnecting ${d.name}` : `Connecting ${d.name}`, () =>
                    d.connected ? disconnectBluetoothDevice(d.id) : connectBluetoothDevice(d.id),
                  );
                }}
              >
                <Ic n="bt" />
                <div>
                  <b>{d.name}</b>
                  <small>{d.connected ? 'Connected' : d.status || 'Paired'}</small>
                </div>
              </button>
            ))}
        </div>
      </article>

      <div className="au-quick au-rise" style={rise(3)}>
        {settings.enableHotspotToggle && hotspot?.supported !== false && (
          <button
            type="button"
            className={`au-pill${hotspot?.enabled ? ' on' : ''}`}
            aria-pressed={Boolean(hotspot?.enabled)}
            onClick={() =>
              void act('Hotspot', async () => {
                const res = await toggleHotspot();
                setHotspot((prev) => (prev ? { ...prev, enabled: res.enabled } : prev));
                toast(`Hotspot ${res.enabled ? 'on' : 'off'}`);
              })
            }
          >
            <Ic n="wifi" />
            Hotspot
          </button>
        )}
        {settings.enablePowerSaverToggle && (
          <button
            type="button"
            className={`au-pill${power?.is_power_saver ? ' on' : ''}`}
            aria-pressed={Boolean(power?.is_power_saver)}
            onClick={() =>
              void act('Battery saver', async () => {
                const res = await togglePowerSaver();
                setPower((prev) => (prev ? { ...prev, is_power_saver: res.is_power_saver } : prev));
                toast(`Battery saver ${res.is_power_saver ? 'on' : 'off'}`);
              })
            }
          >
            <Ic n="battery" />
            Battery saver
          </button>
        )}
        {settings.enableCastingToggle && (
          <button
            type="button"
            className="au-pill"
            onClick={() => {
              toast('Opening Cast…');
              void openExternalUrl('ms-settings:project');
            }}
          >
            <Ic n="cast" />
            Cast
          </button>
        )}
        <button
          type="button"
          className="au-pill"
          onClick={() => {
            void openExternalUrl('ms-settings:network');
          }}
        >
          <Ic n="shield" />
          Network settings
        </button>
      </div>
    </>
  );
};
