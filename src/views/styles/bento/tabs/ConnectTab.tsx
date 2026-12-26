import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getHotspotState,
  getNetworkAdapters,
  getWifiThroughput,
  type HotspotState,
  type NetworkAdapterInfo,
  openExternalUrl,
  setHotspotConfig,
  toggleHotspot,
} from '../../../../services/hostBridge';
import { formatRate } from '../format';
import { Icon, type IconName } from '../icons';
import { useRadios } from '../radios';
import { useToast } from '../toast';
import type { CssVars } from '../types';
import { Chip, Hd, Switch, useViewActive } from '../ui';

const POLL_MS = 6000;

function SignalBars({ level }: { level: number }) {
  return (
    <span className="bars-s" aria-hidden="true">
      {[1, 2, 3, 4].map((i) => {
        const style: CssVars = { height: i * 3, opacity: i <= level ? 1 : 0.25 };
        return <i key={i} style={style} />;
      })}
    </span>
  );
}

function deviceGlyph(name: string, audio?: boolean): IconName {
  const n = name.toLowerCase();
  if (audio || /buds|ear|head|anc|soundcore|jabra|airpods|speaker/.test(n)) return 'headphones';
  if (/controller|xbox|dualshock|dualsense|gamepad/.test(n)) return 'gamepad';
  if (/phone|pixel|iphone|galaxy/.test(n)) return 'cast';
  return 'bluetooth';
}

/** Password field with a reveal toggle. */
function SecretInput(props: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  onEnter?: () => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <span className="cn-pw">
      <input
        className="inp"
        type={shown ? 'text' : 'password'}
        value={props.value}
        placeholder={props.placeholder}
        aria-label={props.label}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') props.onEnter?.();
        }}
      />
      <button
        type="button"
        className="cn-eye"
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
      >
        <Icon name={shown ? 'eye-off' : 'eye'} />
      </button>
    </span>
  );
}

/** Adapters, hotspot and Wi-Fi throughput: only polled while this tab is on screen. */
function useNetworkExtras() {
  const active = useViewActive();
  const { wifi } = useRadios();
  const connected = wifi?.connected === true;
  const [adapters, setAdapters] = useState<NetworkAdapterInfo[] | null>(null);
  const [hotspot, setHotspot] = useState<HotspotState | null | 'error'>(null);
  const [rate, setRate] = useState<{ rx: number; tx: number } | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const [a, h] = await Promise.allSettled([getNetworkAdapters(), getHotspotState()]);
    if (!alive.current) return;
    if (a.status === 'fulfilled') setAdapters(a.value);
    else console.warn('[bento] adapters unavailable', a.reason);
    if (h.status === 'fulfilled') setHotspot(h.value);
    else {
      console.warn('[bento] hotspot state unavailable', h.reason);
      setHotspot((prev) => (prev === null ? 'error' : prev));
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [active, refresh]);

  useEffect(() => {
    if (!active || !connected) {
      setRate(null);
      return;
    }
    let cancelled = false;
    const poll = () =>
      getWifiThroughput()
        .then((t) => {
          if (!cancelled) setRate(t.available ? { rx: t.rx_kbps, tx: t.tx_kbps } : null);
        })
        .catch((error: unknown) => console.warn('[bento] Wi-Fi throughput unavailable', error));
    poll();
    const id = window.setInterval(poll, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [active, connected]);

  return { adapters, hotspot, rate, refresh };
}

function WifiCard({ rate, ip }: { rate: { rx: number; tx: number } | null; ip: string }) {
  const radios = useRadios();
  const toast = useToast();
  const { wifi } = radios;
  const [adding, setAdding] = useState(false);
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hue: CssVars = { '--h': 190 };
  const level = Math.max(1, Math.min(4, Math.ceil(((wifi?.signal ?? 0) / 100) * 4)));
  const saved = (wifi?.profiles ?? []).filter((p) => p !== wifi?.ssid);

  const submit = async () => {
    const name = ssid.trim();
    if (!name) {
      setError('Enter the network name');
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await radios.addWifi(name, password);
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    setAdding(false);
    setSsid('');
    setPassword('');
  };

  const copyIp = () => {
    navigator.clipboard
      .writeText(ip)
      .then(() => toast(`Copied IP · ${ip}`, { icon: 'copy', ms: 1600 }))
      .catch(() => toast('Could not copy the IP address', { icon: 'x' }));
  };

  return (
    <div className="card" style={hue}>
      <Hd
        icon="wifi"
        label="Wi-Fi"
        sp={
          <>
            <button
              type="button"
              className="btn btn-mini"
              disabled={wifi?.enabled !== true}
              aria-expanded={adding}
              onClick={() => {
                setAdding((open) => !open);
                setError(null);
              }}
            >
              <Icon name={adding ? 'x' : 'plus'} />
              {adding ? 'Cancel' : 'Add network'}
            </button>
            <button
              type="button"
              className="btn sq btn-mini"
              title="Open Windows network list"
              aria-label="Open Windows network list"
              onClick={() => {
                void openExternalUrl('ms-availablenetworks:');
                toast('Opened the Windows network flyout', { icon: 'ext', ms: 1600 });
              }}
            >
              <Icon name="ext" />
            </button>
            <Switch
              label="Wi-Fi"
              on={wifi?.enabled === true}
              onChange={(next) => void radios.setWifi(next)}
            />
          </>
        }
      />
      <div className="cn-l scroll">
        {adding ? (
          <form
            className="cn-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <input
              className="inp"
              value={ssid}
              placeholder="Network name (SSID)"
              aria-label="Network name"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setSsid(e.target.value)}
            />
            <SecretInput
              value={password}
              onChange={setPassword}
              placeholder="Password (blank for open networks)"
              label="Wi-Fi password"
              onEnter={() => void submit()}
            />
            <button type="submit" className="btn pri" disabled={busy}>
              <Icon name="wifi" />
              {busy ? 'Connecting…' : 'Connect'}
            </button>
            {error ? (
              <div className="cn-err" role="alert">
                {error}
              </div>
            ) : null}
          </form>
        ) : null}
        {wifi === null ? <div className="ls-empty">Reading Wi-Fi state…</div> : null}
        {wifi && !wifi.enabled ? <div className="ls-empty">Wi-Fi is turned off.</div> : null}
        {wifi?.enabled && wifi.connected && wifi.ssid ? (
          <div className="dev">
            <span className="ic">
              <Icon name="wifi" />
            </span>
            <div>
              <b>{wifi.ssid}</b>
              <small>
                Connected{wifi.band ? ` · ${wifi.band}` : ''}
                {wifi.signal ? ` · ${Math.round(wifi.signal)}%` : ''}
              </small>
              {rate || ip ? (
                <small className="cn-rate">
                  {rate ? `↓ ${formatRate(rate.rx)}  ↑ ${formatRate(rate.tx)}` : ''}
                  {rate && ip ? ' · ' : ''}
                  {ip ? (
                    <button
                      type="button"
                      className="cn-ip"
                      title="Copy IP address"
                      onClick={copyIp}
                    >
                      {ip}
                    </button>
                  ) : null}
                </small>
              ) : null}
            </div>
            <SignalBars level={level} />
            <button
              type="button"
              className="chip ac"
              title="Disconnect"
              onClick={() => void radios.leaveWifi()}
            >
              Disconnect
            </button>
          </div>
        ) : null}
        {wifi?.enabled && !wifi.connected ? (
          <div className="ls-empty">Not connected to a network.</div>
        ) : null}
        {wifi?.enabled
          ? saved.map((name) => (
              <div key={name} className="dev">
                <span className="ic">
                  <Icon name="wifi" />
                </span>
                <div>
                  <b>{name}</b>
                  <small>Saved network</small>
                </div>
                <button
                  type="button"
                  className="chip"
                  title={`Connect to ${name}`}
                  onClick={() => void radios.joinWifi(name)}
                >
                  Connect
                </button>
                <button
                  type="button"
                  className="rb cn-x"
                  title={`Forget ${name}`}
                  aria-label={`Forget ${name}`}
                  onClick={() => void radios.forgetWifi(name)}
                >
                  <Icon name="trash" />
                </button>
              </div>
            ))
          : null}
      </div>
    </div>
  );
}

function BluetoothCard() {
  const radios = useRadios();
  const { bt } = radios;
  const hue: CssVars = { '--h': 250 };
  const connected = bt?.devices.filter((d) => d.connected).length ?? 0;
  return (
    <div className="card" style={hue}>
      <Hd
        icon="bluetooth"
        label="Bluetooth"
        sp={
          <>
            {bt?.enabled ? <Chip>{`${connected} connected`}</Chip> : null}
            <Switch
              label="Bluetooth"
              on={bt?.enabled === true}
              onChange={(next) => void radios.setBt(next)}
            />
          </>
        }
      />
      <div className="cn-l scroll">
        {bt === null ? <div className="ls-empty">Reading Bluetooth state…</div> : null}
        {bt && !bt.enabled ? <div className="ls-empty">Bluetooth is turned off.</div> : null}
        {bt?.enabled && bt.devices.length === 0 ? (
          <div className="ls-empty">No paired devices.</div>
        ) : null}
        {bt?.enabled
          ? bt.devices.map((device) => (
              <div key={device.id} className="dev">
                <span className="ic">
                  <Icon name={deviceGlyph(device.name, device.is_audio)} />
                </span>
                <div>
                  <b>{device.name}</b>
                  <small>{device.is_audio ? 'Audio device' : 'Device'}</small>
                </div>
                <button
                  type="button"
                  className={device.connected ? 'chip ac' : 'chip'}
                  title={device.connected ? 'Disconnect' : 'Connect'}
                  onClick={() => void radios.toggleDevice(device)}
                >
                  {device.connected ? 'Connected' : 'Paired'}
                </button>
              </div>
            ))
          : null}
      </div>
      {bt?.enabled && (bt.adapter_name || bt.version) ? (
        <div className="cn-f">{[bt.adapter_name, bt.version].filter(Boolean).join(' · ')}</div>
      ) : null}
    </div>
  );
}

function HotspotCard({
  state,
  onChanged,
}: {
  state: HotspotState | null | 'error';
  onChanged: () => Promise<void>;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [ssid, setSsid] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hue: CssVars = { '--h': 28 };
  const hs = state !== null && state !== 'error' ? state : null;

  const toggle = async () => {
    setBusy(true);
    try {
      const res = await toggleHotspot();
      if (!res.success) throw new Error('The host could not change the hotspot');
      toast(res.enabled ? 'Mobile hotspot on' : 'Mobile hotspot off', { icon: 'wifi', ms: 1800 });
    } catch (e) {
      console.warn('[bento] hotspot toggle failed', e);
      toast('Hotspot toggle failed', { icon: 'x' });
    } finally {
      window.setTimeout(() => void onChanged().finally(() => setBusy(false)), 1200);
    }
  };

  const save = async () => {
    const name = ssid.trim();
    if (!name || name.length > 32) {
      setError('Name must be 1–32 characters');
      return;
    }
    if (pass.length < 8 || pass.length > 64) {
      setError('Password must be 8–64 characters');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await setHotspotConfig(name, pass);
      if (!res.success) {
        setError(res.reason || 'Could not update the hotspot');
        return;
      }
      toast(`Hotspot renamed to “${name}”`, { icon: 'check', ms: 1800 });
      setEditing(false);
      await onChanged();
    } catch (e) {
      console.warn('[bento] hotspot config failed', e);
      setError('Could not update the hotspot');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card cn-s" style={hue}>
      <Hd
        icon="cast"
        label="Hotspot"
        sp={
          hs?.supported ? (
            <Switch
              label="Mobile hotspot"
              on={hs.enabled}
              onChange={() => {
                if (!busy) void toggle();
              }}
            />
          ) : undefined
        }
      />
      {state === null ? <div className="ls-empty">Reading hotspot state…</div> : null}
      {state === 'error' ? <div className="ls-empty">Hotspot state is unavailable.</div> : null}
      {hs && !hs.supported ? (
        <div className="ls-empty">This PC does not support a mobile hotspot.</div>
      ) : null}
      {hs?.supported && !editing ? (
        <div className="dev cn-first">
          <span className="ic">
            <Icon name="cast" />
          </span>
          <div>
            <b>{hs.ssid || 'Hotspot'}</b>
            <small>
              {hs.enabled ? `${hs.clients} connected · ` : 'Off · '}
              {hs.band}
            </small>
          </div>
          <button
            type="button"
            className="chip"
            onClick={() => {
              setSsid(hs.ssid ?? '');
              setPass(hs.passphrase ?? '');
              setError(null);
              setEditing(true);
            }}
          >
            Edit
          </button>
        </div>
      ) : null}
      {hs?.supported && editing ? (
        <form
          className="cn-form cn-form-h"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input
            className="inp"
            value={ssid}
            maxLength={32}
            placeholder="Hotspot name"
            aria-label="Hotspot name"
            autoComplete="off"
            onChange={(e) => setSsid(e.target.value)}
          />
          <SecretInput
            value={pass}
            onChange={setPass}
            placeholder="Password (8+ characters)"
            label="Hotspot password"
            onEnter={() => void save()}
          />
          <span className="cn-row">
            <button type="submit" className="btn pri" disabled={busy}>
              <Icon name="check" />
              Save
            </button>
            <button type="button" className="btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </span>
          {error ? (
            <div className="cn-err" role="alert">
              {error}
            </div>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}

function AdaptersCard({ adapters }: { adapters: NetworkAdapterInfo[] | null }) {
  const radios = useRadios();
  const toast = useToast();
  const hue: CssVars = { '--h': 172 };
  return (
    <div className="card cn-s" style={hue}>
      <Hd
        icon="globe"
        label="Network"
        sp={
          <>
            <span className="cn-sv">Power saver</span>
            <Switch
              label="Power saver"
              on={radios.saver === true}
              onChange={() => {
                const next = radios.saver !== true;
                void radios.toggleSaver().then((ok) => {
                  if (!ok) return;
                  toast(next ? 'Battery saver on' : 'Battery saver off', {
                    icon: 'bolt',
                    ms: 1500,
                  });
                });
              }}
            />
          </>
        }
      />
      <div className="cn-l scroll">
        {adapters === null ? <div className="ls-empty">Reading adapters…</div> : null}
        {adapters?.length === 0 ? <div className="ls-empty">No network adapters found.</div> : null}
        {adapters?.map((adapter) => (
          <div key={adapter.id} className="dev cn-ad">
            <span className={adapter.is_connected ? 'ic' : 'ic off'}>
              <Icon name={adapter.type === 'wifi' ? 'wifi' : 'plug'} />
            </span>
            <div>
              <b>{adapter.name}</b>
              <small>
                {adapter.is_connected ? adapter.ip_address || 'Connected' : 'Disconnected'}
                {adapter.speed_mbps > 0
                  ? ` · ${
                      adapter.speed_mbps >= 1000
                        ? `${adapter.speed_mbps / 1000} Gbps`
                        : `${adapter.speed_mbps} Mbps`
                    }`
                  : ''}
              </small>
            </div>
            <Chip ac={adapter.is_connected}>{adapter.is_connected ? 'Up' : 'Down'}</Chip>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ConnectTab() {
  const { adapters, hotspot, rate, refresh } = useNetworkExtras();
  const ip = adapters?.find((a) => a.type === 'wifi' && a.is_connected)?.ip_address ?? '';
  return (
    <div className="cn">
      <WifiCard rate={rate} ip={ip} />
      <BluetoothCard />
      <HotspotCard state={hotspot} onChanged={refresh} />
      <AdaptersCard adapters={adapters} />
    </div>
  );
}
