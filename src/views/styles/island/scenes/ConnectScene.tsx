import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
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
  getPowerMode,
  getWifiState,
  getWifiThroughput,
  type HotspotState,
  type NetworkAdapterInfo,
  openExternalUrl,
  type PowerModeState,
  setBluetoothEnabled,
  setHotspotConfig,
  setWifiEnabled,
  toggleHotspot,
  togglePowerSaver,
  type WifiState,
} from '../../../../services/hostBridge';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { type CssVars, warn } from '../model';
import { errText, reportFail, reportOk } from '../notices';
import { Sheet } from '../Sheet';

interface SceneProps {
  active: boolean;
}

const SIG_HEIGHTS = [5, 8, 11, 14];
const REFRESH_MS = 6000;
const SETTLE_MS = 1200;

const Signal = ({ bars }: { bars: number }) => (
  <span className="sig" aria-hidden="true">
    {SIG_HEIGHTS.map((h, i) => (
      <i key={h} style={{ height: h }} className={i < bars ? 'f' : undefined} />
    ))}
  </span>
);

const speed = (kbps: number): string =>
  kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} MB/s` : `${Math.round(kbps)} KB/s`;

/** Password field with a show/hide switch. */
const SecretField = ({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
}) => {
  const [shown, setShown] = useState(false);
  return (
    <div className="fld-row">
      <input
        className="fld"
        type={shown ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className="tchip"
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    </div>
  );
};

const AddNetworkSheet = ({ onClose, onDone }: { onClose: () => void; onDone: () => void }) => {
  const { notify } = useIsland();
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const name = ssid.trim();
    if (!name) {
      setError('Enter the network name');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await addAndConnectWifi(name, password);
      if (!res.success) {
        setError(res.message || 'Connection failed');
        return;
      }
      reportOk(notify, 'Connected', name, 'Wi-Fi', 'wifi');
      onDone();
      onClose();
    } catch (err) {
      warn('could not add Wi-Fi network', err);
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Join a network" icon="wifi" onClose={onClose} width={400}>
      <form
        className="frm"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          <small>Network name</small>
          <input
            className="fld"
            value={ssid}
            maxLength={32}
            placeholder="SSID"
            data-autofocus
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setSsid(e.target.value)}
          />
        </label>
        <div>
          <small>Password</small>
          <SecretField
            value={password}
            onChange={setPassword}
            label="Wi-Fi password"
            placeholder="Leave empty for open networks"
          />
        </div>
        {error && (
          <p className="frm-err" role="alert">
            {error}
          </p>
        )}
        <div className="frm-act">
          <button type="button" className="tchip" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="tchip pri" disabled={busy}>
            {busy && <Icon name="refresh" size={13} className="spin" />}
            Connect
          </button>
        </div>
      </form>
    </Sheet>
  );
};

const HotspotSheet = ({
  state,
  onClose,
  onDone,
}: {
  state: HotspotState | null;
  onClose: () => void;
  onDone: () => void;
}) => {
  const { notify } = useIsland();
  const [ssid, setSsid] = useState(state?.ssid || 'Canopy Hotspot');
  const [password, setPassword] = useState(state?.passphrase ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const name = ssid.trim();
    if (!name || name.length > 32) return setError('Network name must be 1–32 characters');
    if (password.length < 8 || password.length > 64)
      return setError('Password must be 8–64 characters');
    setBusy(true);
    setError(null);
    try {
      const res = await setHotspotConfig(name, password);
      if (!res.success) {
        setError(res.reason || 'The host rejected the hotspot settings');
        return;
      }
      reportOk(notify, 'Hotspot updated', name, 'Hotspot', 'radio');
      onDone();
      onClose();
    } catch (err) {
      warn('could not save hotspot settings', err);
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Mobile hotspot" icon="radio" onClose={onClose} width={400}>
      <form
        className="frm"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          <small>Network name</small>
          <input
            className="fld"
            value={ssid}
            maxLength={32}
            data-autofocus
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setSsid(e.target.value)}
          />
        </label>
        <div>
          <small>Password (8–64 characters)</small>
          <SecretField value={password} onChange={setPassword} label="Hotspot password" />
        </div>
        {error && (
          <p className="frm-err" role="alert">
            {error}
          </p>
        )}
        <div className="frm-act">
          <button type="button" className="tchip" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="tchip pri" disabled={busy}>
            {busy && <Icon name="refresh" size={13} className="spin" />}
            Save
          </button>
        </div>
      </form>
    </Sheet>
  );
};

export const ConnectScene = ({ active }: SceneProps) => {
  const { settings } = useSettings();
  const { data, mode, notify } = useIsland();
  const [wifi, setWifi] = useState<WifiState | null>(null);
  const [bt, setBt] = useState<BluetoothState | null>(null);
  const [adapters, setAdapters] = useState<NetworkAdapterInfo[]>([]);
  const [hotspot, setHotspot] = useState<HotspotState | null>(null);
  const [power, setPower] = useState<PowerModeState | null>(null);
  const [rate, setRate] = useState<{ rx: number; tx: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'wifi' | 'hotspot' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const timers = useRef(new Set<number>());
  const visible = active && mode === 'full';

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  }, []);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const id of pending) window.clearTimeout(id);
      pending.clear();
    };
  }, []);

  // One failing subsystem (no Bluetooth radio, no hotspot API) must not discard the rest.
  const refresh = useCallback(async (): Promise<WifiState | null> => {
    setRefreshing(true);
    try {
      const [w, b, a, h, p] = await Promise.allSettled([
        getWifiState(),
        getBluetoothState(),
        getNetworkAdapters(),
        getHotspotState(),
        getPowerMode(),
      ]);
      if (w.status === 'fulfilled') setWifi(w.value);
      else warn('Wi-Fi state unavailable', w.reason);
      if (b.status === 'fulfilled') setBt(b.value);
      else warn('Bluetooth state unavailable', b.reason);
      if (a.status === 'fulfilled') setAdapters(a.value);
      else warn('network adapters unavailable', a.reason);
      if (h.status === 'fulfilled') setHotspot(h.value);
      else warn('hotspot state unavailable', h.reason);
      if (p.status === 'fulfilled') setPower(p.value);
      else warn('power mode unavailable', p.reason);
      return w.status === 'fulfilled' ? w.value : null;
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    void refresh();
    const id = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => window.clearInterval(id);
  }, [visible, refresh]);

  const confirmClick = useConfirmClick();
  const connectedSsid = wifi?.connected ? (wifi.ssid ?? 'Connected') : null;

  // Throughput only while connected and on screen.
  useEffect(() => {
    if (!visible || !connectedSsid) {
      setRate(null);
      return;
    }
    let alive = true;
    const poll = () =>
      getWifiThroughput()
        .then((t) => {
          if (alive) setRate(t.available ? { rx: t.rx_kbps, tx: t.tx_kbps } : null);
        })
        .catch((err: unknown) => warn('Wi-Fi throughput unavailable', err));
    void poll();
    const id = window.setInterval(poll, 1500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [visible, connectedSsid]);

  /** Runs one exclusive action: marks it busy, reports failures, refreshes afterwards. */
  const act = async (key: string, title: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      warn(`${title} failed`, err);
      reportFail(notify, title, errText(err), 'wifi');
    }
    await refresh();
    setBusy(null);
  };

  const toggleWifi = async () => {
    if (!wifi) return;
    const next = !wifi.enabled;
    setWifi({ ...wifi, enabled: next });
    try {
      if (!(await setWifiEnabled(next))) throw new Error('The host rejected the change');
      reportOk(
        notify,
        next ? 'Wi-Fi on' : 'Wi-Fi off',
        next ? 'Radio enabled' : 'Radio disabled',
        'Wi-Fi',
        'wifi',
      );
    } catch (err) {
      warn('could not toggle Wi-Fi', err);
      setWifi({ ...wifi, enabled: !next });
      reportFail(notify, `Couldn't turn Wi-Fi ${next ? 'on' : 'off'}`, errText(err), 'wifi');
    }
    later(() => void refresh(), SETTLE_MS);
  };

  const toggleBluetooth = async () => {
    if (!bt) return;
    const next = !bt.enabled;
    setBt({ ...bt, enabled: next });
    try {
      if (!(await setBluetoothEnabled(next))) throw new Error('The host rejected the change');
      reportOk(
        notify,
        next ? 'Bluetooth on' : 'Bluetooth off',
        next ? 'Radio enabled' : 'Radio disabled',
        'Bluetooth',
        'bluetooth',
      );
    } catch (err) {
      warn('could not toggle Bluetooth', err);
      setBt({ ...bt, enabled: !next });
      reportFail(
        notify,
        `Couldn't turn Bluetooth ${next ? 'on' : 'off'}`,
        errText(err),
        'bluetooth',
      );
    }
    later(() => void refresh(), SETTLE_MS);
  };

  const joinNetwork = (name: string) =>
    act(`wifi:${name}`, `Couldn't join ${name}`, async () => {
      if (!(await connectWifi(name))) throw new Error('Windows did not start the connection');
      await new Promise((r) => later(() => r(null), 1500));
      const state = await refresh();
      if (state?.connected && state.ssid === name)
        reportOk(notify, 'Connected', name, 'Wi-Fi', 'wifi');
      else
        reportFail(notify, `Not connected to ${name} yet`, 'Check the password or signal', 'wifi');
    });

  const leaveNetwork = () =>
    act('wifi:leave', "Couldn't disconnect", async () => {
      await disconnectWifi();
      reportOk(notify, 'Disconnected', connectedSsid ?? 'Wi-Fi', 'Wi-Fi', 'wifi');
    });

  const forgetNetwork = async (name: string) => {
    if (!confirmClick(name)) {
      reportOk(notify, 'Click again to forget', name, 'Wi-Fi', 'trash');
      return;
    }
    await act(`wifi:forget:${name}`, `Couldn't remove ${name}`, async () => {
      await deleteWifiProfile(name);
      reportOk(notify, 'Network removed', name, 'Wi-Fi', 'trash');
    });
  };

  const flipDevice = (id: string, connected: boolean, name: string) =>
    act(`bt:${id}`, `Couldn't ${connected ? 'disconnect' : 'connect'} ${name}`, async () => {
      const res = connected
        ? await disconnectBluetoothDevice(id)
        : await connectBluetoothDevice(id);
      if (!res.success) throw new Error(res.message ?? 'The device did not respond');
    });

  const flipHotspot = () =>
    act('hotspot', "Couldn't toggle hotspot", async () => {
      const res = await toggleHotspot();
      if (!res.success) throw new Error('The host could not change the hotspot');
      reportOk(
        notify,
        res.enabled ? 'Hotspot on' : 'Hotspot off',
        hotspot?.ssid ?? 'Mobile hotspot',
        'Hotspot',
        'radio',
      );
    });

  const flipPowerSaver = () =>
    act('power', "Couldn't change the power plan", async () => {
      const res = await togglePowerSaver();
      if (!res.success) throw new Error('The host could not switch power plans');
      reportOk(
        notify,
        res.is_power_saver ? 'Power Saver' : 'Balanced performance',
        'Windows power plan',
        'Power',
        'zap',
      );
    });

  const openNetworks = () => {
    openExternalUrl('ms-availablenetworks:').catch((err: unknown) =>
      reportFail(notify, "Couldn't open Wi-Fi networks", errText(err), 'wifi'),
    );
  };
  const castScreen = () => {
    openExternalUrl('ms-settings:project')
      .then((ok) => {
        if (!ok)
          reportFail(
            notify,
            "Couldn't open display settings",
            'Windows rejected the request',
            'cast',
          );
      })
      .catch((err: unknown) =>
        reportFail(notify, "Couldn't open display settings", errText(err), 'cast'),
      );
  };

  const saved = (wifi?.profiles ?? []).filter((p) => p !== connectedSsid);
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
  const showHotspot = settings.enableHotspotToggle !== false && hotspot?.supported !== false;
  const showSaver = settings.enablePowerSaverToggle !== false;
  const showCast = settings.enableCastingToggle !== false;

  return (
    <div className="cn">
      <div className="card cn-card">
        <div className="cn-h">
          <div className="eyebrow">
            <Icon name="wifi" size={14} />
            Wi-Fi
          </div>
          <div className="cn-tools">
            <button
              type="button"
              className="rbtn sm"
              aria-label="Refresh network status"
              title="Refresh"
              disabled={refreshing}
              onClick={() => void refresh()}
            >
              <Icon name="refresh" size={13} className={refreshing ? 'spin' : undefined} />
            </button>
            <button
              type="button"
              className="rbtn sm"
              aria-label="Join a network"
              title="Join a network"
              disabled={!wifi?.enabled}
              onClick={() => setSheet('wifi')}
            >
              <Icon name="plus" size={14} />
            </button>
            <button
              type="button"
              className="tg"
              aria-label="Wi-Fi"
              aria-pressed={wifi?.enabled ?? false}
              onClick={() => void toggleWifi()}
            />
          </div>
        </div>
        <div className="cn-list">
          {!wifi?.enabled ? (
            <div className="empty" style={{ padding: '40px 0' }}>
              <Icon name="wifi" size={26} />
              {wifi ? 'Wi-Fi is off' : 'Checking Wi-Fi…'}
            </div>
          ) : (
            <>
              {connectedSsid && (
                <div className="cn-row on">
                  <Signal bars={bars} />
                  <div className="rt">
                    <b>{connectedSsid}</b>
                    <span>
                      Connected{wifi.band ? ` · ${wifi.band}` : ''}
                      {rate ? ` · ↓ ${speed(rate.rx)} ↑ ${speed(rate.tx)}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="row-x"
                    aria-label={`Disconnect from ${connectedSsid}`}
                    title="Disconnect"
                    disabled={busy !== null}
                    onClick={() => void leaveNetwork()}
                  >
                    {busy === 'wifi:leave' ? (
                      <Icon name="refresh" size={13} className="spin" />
                    ) : (
                      <Icon name="x" size={13} />
                    )}
                  </button>
                </div>
              )}
              {saved.map((name) => (
                <div className="cn-row has-x" key={name}>
                  <button
                    type="button"
                    className="row-main"
                    disabled={busy !== null}
                    onClick={() => void joinNetwork(name)}
                  >
                    {busy === `wifi:${name}` ? (
                      <Icon name="refresh" size={14} className="spin" />
                    ) : (
                      <Signal bars={0} />
                    )}
                    <span className="rt">
                      <b>{name}</b>
                      <span>Saved network · tap to connect</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="row-x"
                    aria-label={`Forget ${name}`}
                    title="Forget network"
                    disabled={busy !== null}
                    onClick={() => void forgetNetwork(name)}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              ))}
              {!connectedSsid && saved.length === 0 && (
                <div className="empty" style={{ padding: '30px 0' }}>
                  <Icon name="wifi" size={26} />
                  No saved networks
                </div>
              )}
              <button type="button" className="cn-more" onClick={openNetworks}>
                <Icon name="radio" size={13} />
                Show available networks
              </button>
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
              {bt ? 'Bluetooth is off' : 'Checking Bluetooth…'}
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
                  <span>
                    {d.connected ? 'Connected · tap to disconnect' : 'Paired · tap to connect'}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="cn-side">
        <div className="card cn-stat">
          <div>
            <small>Status</small>
            <b className={online ? 'ok' : undefined}>{online ? '● Online' : '○ Offline'}</b>
          </div>
          <div>
            <small>Local IP</small>
            <b className="mono">{link?.ip_address || '—'}</b>
          </div>
          <div>
            <small>Link</small>
            <b>{link && link.speed_mbps > 0 ? `${link.speed_mbps} Mbps` : '—'}</b>
          </div>
          <div>
            <small>Battery</small>
            <b className="bat">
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
        {(showHotspot || showSaver || showCast) && (
          <div className="card cn-quick">
            {showHotspot && (
              <div className="q-row">
                <Icon name="radio" size={15} />
                <div className="rt">
                  <b>Hotspot</b>
                  <span>
                    {hotspot?.enabled ? `${hotspot.clients} connected` : (hotspot?.ssid ?? 'Off')}
                  </span>
                </div>
                <button
                  type="button"
                  className="rbtn sm"
                  aria-label="Hotspot settings"
                  title="Hotspot name & password"
                  disabled={!hotspot}
                  onClick={() => setSheet('hotspot')}
                >
                  <Icon name="sliders" size={13} />
                </button>
                <button
                  type="button"
                  className="tg"
                  aria-label="Mobile hotspot"
                  aria-pressed={hotspot?.enabled ?? false}
                  disabled={busy !== null || !hotspot}
                  onClick={() => void flipHotspot()}
                />
              </div>
            )}
            {showSaver && (
              <div className="q-row">
                <Icon name="zap" size={15} />
                <div className="rt">
                  <b>Power saver</b>
                  <span>{power?.active_scheme ?? 'Windows power plan'}</span>
                </div>
                <button
                  type="button"
                  className="tg"
                  aria-label="Power saver"
                  aria-pressed={power?.is_power_saver ?? false}
                  disabled={busy !== null || !power}
                  onClick={() => void flipPowerSaver()}
                />
              </div>
            )}
            {showCast && (
              <div className="q-row">
                <Icon name="cast" size={15} />
                <div className="rt">
                  <b>Cast screen</b>
                  <span>Wireless display</span>
                </div>
                <button type="button" className="tchip" onClick={castScreen}>
                  Open
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {sheet === 'wifi' && (
        <AddNetworkSheet
          onClose={() => setSheet(null)}
          onDone={() => later(() => void refresh(), 1500)}
        />
      )}
      {sheet === 'hotspot' && (
        <HotspotSheet
          state={hotspot}
          onClose={() => setSheet(null)}
          onDone={() => void refresh()}
        />
      )}
    </div>
  );
};
