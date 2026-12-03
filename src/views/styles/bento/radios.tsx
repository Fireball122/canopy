import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type BluetoothDeviceInfo,
  type BluetoothState,
  connectBluetoothDevice,
  connectWifi,
  disconnectBluetoothDevice,
  disconnectWifi,
  getBluetoothState,
  getPowerMode,
  getWifiState,
  setBluetoothEnabled,
  setWifiEnabled,
  togglePowerSaver,
  type WifiState,
} from '../../../services/hostBridge';
import type { ToastFn } from './toast';

export interface Radios {
  wifi: WifiState | null;
  bt: BluetoothState | null;
  saver: boolean | null;
  refresh: () => Promise<void>;
  setWifi: (enabled: boolean) => Promise<void>;
  setBt: (enabled: boolean) => Promise<void>;
  toggleSaver: () => Promise<void>;
  joinWifi: (ssid: string) => Promise<void>;
  leaveWifi: () => Promise<void>;
  toggleDevice: (device: BluetoothDeviceInfo) => Promise<void>;
}

export const RadioContext = createContext<Radios | null>(null);

export function useRadios(): Radios {
  const radios = useContext(RadioContext);
  if (!radios) {
    throw new Error('useRadios must be used inside <RadioContext.Provider>');
  }
  return radios;
}

const POLL_MS = 6000;

/** Wi-Fi / Bluetooth / power-saver state, polled while the panel is visible. */
export function useRadiosState(active: boolean, toast: ToastFn): Radios {
  const [wifi, setWifiState] = useState<WifiState | null>(null);
  const [bt, setBtState] = useState<BluetoothState | null>(null);
  const [saver, setSaver] = useState<boolean | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const [w, b, p] = await Promise.allSettled([
      getWifiState(),
      getBluetoothState(),
      getPowerMode(),
    ]);
    if (!mounted.current) return;
    if (w.status === 'fulfilled') setWifiState(w.value);
    else console.warn('[bento] wifi state unavailable', w.reason);
    if (b.status === 'fulfilled') setBtState(b.value);
    else console.warn('[bento] bluetooth state unavailable', b.reason);
    if (p.status === 'fulfilled') setSaver(p.value.is_power_saver);
    else console.warn('[bento] power mode unavailable', p.reason);
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [active, refresh]);

  const guard = useCallback(
    async (label: string, action: () => Promise<unknown>) => {
      try {
        await action();
      } catch (error) {
        console.warn(`[bento] ${label} failed`, error);
        toast(`${label} failed`, { icon: 'x' });
      }
      await refresh();
    },
    [refresh, toast],
  );

  const setWifi = useCallback(
    (enabled: boolean) => {
      setWifiState((s) => (s ? { ...s, enabled, connected: enabled && s.connected } : s));
      return guard('Wi-Fi', () => setWifiEnabled(enabled));
    },
    [guard],
  );

  const setBt = useCallback(
    (enabled: boolean) => {
      setBtState((s) => (s ? { ...s, enabled } : s));
      return guard('Bluetooth', () => setBluetoothEnabled(enabled));
    },
    [guard],
  );

  const toggleSaver = useCallback(() => guard('Battery saver', () => togglePowerSaver()), [guard]);

  const joinWifi = useCallback(
    (ssid: string) =>
      guard('Wi-Fi connect', async () => {
        const ok = await connectWifi(ssid);
        toast(ok ? `Connecting to ${ssid}…` : `Could not join ${ssid}`, {
          icon: ok ? 'wifi' : 'x',
          ms: 2200,
        });
      }),
    [guard, toast],
  );

  const leaveWifi = useCallback(() => guard('Wi-Fi disconnect', () => disconnectWifi()), [guard]);

  const toggleDevice = useCallback(
    (device: BluetoothDeviceInfo) =>
      guard('Bluetooth device', async () => {
        const result = device.connected
          ? await disconnectBluetoothDevice(device.id)
          : await connectBluetoothDevice(device.id);
        toast(
          result.message ?? `${device.connected ? 'Disconnected' : 'Connected'} ${device.name}`,
          { icon: 'bluetooth', ms: 2200 },
        );
      }),
    [guard, toast],
  );

  return useMemo(
    () => ({
      wifi,
      bt,
      saver,
      refresh,
      setWifi,
      setBt,
      toggleSaver,
      joinWifi,
      leaveWifi,
      toggleDevice,
    }),
    [wifi, bt, saver, refresh, setWifi, setBt, toggleSaver, joinWifi, leaveWifi, toggleDevice],
  );
}
