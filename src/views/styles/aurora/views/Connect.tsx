import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import { useConfirmClick } from '../../../../hooks/useConfirmClick';
import { usePanelOpen } from '../../../../hooks/usePanelOpen';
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
  type WifiThroughputState,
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

type SheetMode = 'add' | 'hotspot' | 'adapters';

interface SheetProps {
  mode: SheetMode;
  hotspot: HotspotState | null;
  adapters: NetworkAdapterInfo[];
  toast: ToastFn;
  onClose: () => void;
  onDone: () => void;
}

/** Modal glass sheet for the forms that need typing: add a network, hotspot setup, adapter list. */
const ConnectSheet: React.FC<SheetProps> = ({
  mode,
  hotspot,
  adapters,
  toast,
  onClose,
  onDone,
}) => {
  const [ssid, setSsid] = useState(mode === 'hotspot' ? (hotspot?.ssid ?? '') : '');
  const [pass, setPass] = useState(mode === 'hotspot' ? (hotspot?.passphrase ?? '') : '');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = ssid.trim();
    setError(null);
    if (mode === 'add') {
      if (!name) {
        setError('Enter a network name');
        return;
      }
      setSaving(true);
      try {
        const res = await addAndConnectWifi(name, pass);
        if (!res.success) {
          setError(res.message || 'Connection failed');
          return;
        }
        toast(`Connected to ${name}`);
        onDone();
        onClose();
      } catch (err) {
        console.warn('[aurora] add network failed', err);
        setError('Could not configure the network');
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!name || name.length > 32) {
      setError('Name must be 1–32 characters');
      return;
    }
    if (pass.length < 8 || pass.length > 64) {
      setError('Password must be 8–64 characters');
      return;
    }
    setSaving(true);
    try {
      const res = await setHotspotConfig(name, pass);
      if (!res.success) {
        setError(res.reason || 'Could not update the hotspot');
        return;
      }
      toast(`Hotspot renamed to ${name}`);
      onDone();
      onClose();
    } catch (err) {
      console.warn('[aurora] hotspot config failed', err);
      setError('Could not update the hotspot');
    } finally {
      setSaving(false);
    }
  };

  const title = { add: 'Add network', hotspot: 'Hotspot setup', adapters: 'Adapters' }[mode];

  return (
    <>
      <div className="au-rm-scrim" aria-hidden="true" onClick={onClose} />
      <div className="au-card au-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="au-sheet-h">
          <h3>{title}</h3>
          <button type="button" className="au-net-x" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        {mode === 'adapters' ? (
          <div className="au-sheet-list au-scroll">
            {adapters.length === 0 && <div className="au-mx-empty">No adapters found</div>}
            {adapters.map((a) => (
              <div key={a.id} className={`au-net-row${a.is_connected ? ' cur' : ''}`}>
                <Ic n={a.type === 'wifi' ? 'wifi' : 'activity'} />
                <div>
                  <b>{a.name}</b>
                  <small>
                    {a.description}
                    {a.ip_address ? ` · ${a.ip_address}` : ''}
                    {a.speed_mbps ? ` · ${a.speed_mbps} Mbps` : ''}
                  </small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <form className="au-sheet-f" onSubmit={(e) => void submit(e)}>
            <label>
              <span>{mode === 'add' ? 'Network name' : 'Hotspot name'}</span>
              <input
                ref={firstRef}
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
                maxLength={32}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label>
              <span>Password</span>
              <span className="pw">
                <input
                  type={show ? 'text' : 'password'}
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                  maxLength={64}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="au-chip btn"
                  aria-pressed={show}
                  onClick={() => setShow((v) => !v)}
                >
                  {show ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
            {error && (
              <div className="au-sheet-err" role="alert">
                {error}
              </div>
            )}
            <button type="submit" className="au-pill accent" disabled={saving}>
              {saving ? 'Working…' : mode === 'add' ? 'Connect' : 'Save'}
            </button>
          </form>
        )}
      </div>
    </>
  );
};

export const Connect: React.FC<{ toast: ToastFn }> = ({ toast }) => {
  const { settings } = useSettings();
  const open = usePanelOpen();
  const [wifi, setWifi] = useState<WifiState | null>(null);
  const [bt, setBt] = useState<BluetoothState | null>(null);
  const [hotspot, setHotspot] = useState<HotspotState | null>(null);
  const [power, setPower] = useState<PowerModeState | null>(null);
  const [sheet, setSheet] = useState<'add' | 'hotspot' | 'adapters' | null>(null);
  const [adapters, setAdapters] = useState<NetworkAdapterInfo[]>([]);
  const [traffic, setTraffic] = useState<WifiThroughputState | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    getWifiThroughput()
      .then(setTraffic)
      .catch(() => setTraffic(null));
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

  const confirmClick = useConfirmClick();

  /**
   * Runs a host action, surfaces failures (including Windows refusing the change) as a toast, then
   * re-reads the state shortly after.
   */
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

  const kbps = (n: number) =>
    n >= 1024 ? `${(n / 1024).toFixed(1)} MB/s` : `${Math.round(n)} KB/s`;
  const wifiLive = wifiOn && wifi?.connected ? wifi : null;

  const openSheet = (next: 'add' | 'hotspot' | 'adapters') => {
    setSheet(next);
    if (next === 'adapters') {
      getNetworkAdapters()
        .then(setAdapters)
        .catch((err: unknown) => {
          console.warn('[aurora] could not list adapters', err);
          toast('Could not read network adapters');
        });
    }
  };

  return (
    <>
      <div className="au-p-head au-rise" style={rise(0)}>
        <div>
          <div className="au-eyebrow">Network &amp; devices</div>
          <h2 className="au-h-title">Connect</h2>
        </div>
        <div className="au-cn-tools">
          <span className="au-muted au-small au-cn-sum">{summary}</span>
          <button
            type="button"
            className="au-pill ico"
            aria-label="Add Wi-Fi network"
            title="Add Wi-Fi network"
            onClick={() => openSheet('add')}
          >
            <Ic n="plus" />
          </button>
          <button
            type="button"
            className="au-pill ico"
            aria-label="Hotspot settings"
            title="Hotspot name and password"
            onClick={() => openSheet('hotspot')}
          >
            <Ic n="gear" />
          </button>
          <button
            type="button"
            className="au-pill ico"
            aria-label="Network adapters"
            title="Network adapters"
            onClick={() => openSheet('adapters')}
          >
            <Ic n="activity" />
          </button>
        </div>
      </div>

      <article className="au-card au-cn l au-rise" style={rise(1)}>
        <div className="au-cn-h">
          <div className="ttl">
            <Ic n="wifi" />
            Wi-Fi
            {wifiLive && traffic && (
              <small className="au-cn-rate">
                ↓{kbps(traffic.rx_kbps)} ↑{kbps(traffic.tx_kbps)}
              </small>
            )}
          </div>
          <Switch
            on={wifiOn}
            label="Wi-Fi"
            onChange={(next) => {
              if (busy) return;
              setWifi((prev) => (prev ? { ...prev, enabled: next } : prev));
              void act('Wi-Fi switch', async () => {
                if (!(await setWifiEnabled(next))) throw new Error('Windows refused the change');
                toast(next ? 'Wi-Fi on' : 'Wi-Fi off');
              });
            }}
          />
        </div>
        <div className="au-cn-list au-scroll">
          {!wifiOn && <div className="au-mx-empty">Wi-Fi is off</div>}
          {wifiLive && (
            <div className="au-net-row cur">
              <div>
                <b>{wifiLive.ssid || 'Connected'}</b>
                <small>
                  Connected{wifiLive.band ? ` · ${wifiLive.band}` : ''}
                  {wifiLive.signal ? ` · ${Math.round(wifiLive.signal)}%` : ''}
                </small>
              </div>
              <Signal percent={wifiLive.signal ?? 0} />
              <button
                type="button"
                className="au-net-x"
                aria-label="Disconnect from Wi-Fi"
                title="Disconnect"
                onClick={() =>
                  void act('Disconnecting', async () => {
                    await disconnectWifi();
                    toast('Disconnected from Wi-Fi');
                  })
                }
              >
                <Ic n="x" />
              </button>
            </div>
          )}
          {wifiOn &&
            profiles.map((ssid) => (
              <div key={ssid} className="au-net-wrap">
                <button
                  type="button"
                  className="au-net-row"
                  onClick={() => {
                    toast(`Connecting to ${ssid}…`);
                    void act(`Connecting to ${ssid}`, async () => {
                      if (!(await connectWifi(ssid)))
                        throw new Error('Windows did not start the connection');
                    });
                  }}
                >
                  <div>
                    <b>{ssid}</b>
                    <small>Saved network</small>
                  </div>
                </button>
                <button
                  type="button"
                  className="au-net-x"
                  aria-label={`Forget ${ssid}`}
                  title="Forget network"
                  onClick={() => {
                    if (!confirmClick(ssid)) {
                      toast(`Click again to forget ${ssid}`);
                      return;
                    }
                    void act(`Forgetting ${ssid}`, async () => {
                      await deleteWifiProfile(ssid);
                      toast(`Removed ${ssid}`);
                    });
                  }}
                >
                  <Ic n="trash" />
                </button>
              </div>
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
              if (busy) return;
              setBt((prev) => (prev ? { ...prev, enabled: next } : prev));
              void act('Bluetooth switch', async () => {
                if (!(await setBluetoothEnabled(next)))
                  throw new Error('Windows refused the change');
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
                  void act(
                    d.connected ? `Disconnecting ${d.name}` : `Connecting ${d.name}`,
                    async () => {
                      const res = await (d.connected
                        ? disconnectBluetoothDevice(d.id)
                        : connectBluetoothDevice(d.id));
                      if (!res.success) throw new Error(res.message ?? 'No response');
                    },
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
      {sheet && (
        <ConnectSheet
          mode={sheet}
          hotspot={hotspot}
          adapters={adapters}
          toast={toast}
          onClose={() => setSheet(null)}
          onDone={() => void refresh()}
        />
      )}
    </>
  );
};
