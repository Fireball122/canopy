import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useConfirmClick } from '../../../hooks/useConfirmClick';
import {
  addAndConnectWifi,
  type BluetoothDeviceInfo,
  type BluetoothState,
  connectBluetoothDevice,
  connectWifi,
  deleteWifiProfile,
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
  setWifi: (enabled: boolean) => Promise<unknown>;
  setBt: (enabled: boolean) => Promise<unknown>;
  /** Resolves to false when Windows refused; the failure toast has been shown by then. */
  toggleSaver: () => Promise<boolean>;
  joinWifi: (ssid: string) => Promise<unknown>;
  leaveWifi: () => Promise<unknown>;
  forgetWifi: (ssid: string) => Promise<unknown>;
  /** Joins (or creates) a network with a password; resolves to an error line, or null on success. */
  addWifi: (ssid: string, password: string) => Promise<string | null>;
  toggleDevice: (device: BluetoothDeviceInfo) => Promise<unknown>;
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
  const confirmClick = useConfirmClick();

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
    async (label: string, action: () => Promise<unknown>): Promise<boolean> => {
      let ok = true;
      try {
        // The host answers `false` when Windows refused the change: that is a failure, not a no-op.
        if ((await action()) === false) throw new Error('The host refused the change');
      } catch (error) {
        console.warn(`[bento] ${label} failed`, error);
        toast(`${label} failed`, { icon: 'x' });
        ok = false;
      }
      await refresh();
      return ok;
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
        toast(`Connecting to ${ssid}…`, { icon: 'wifi', ms: 2200 });
        const requested = await connectWifi(ssid);
        if (!requested) return false;
        // Report what Windows actually did instead of assuming the join worked.
        const settle = Promise.withResolvers<void>();
        window.setTimeout(settle.resolve, 1500);
        await settle.promise;
        const next = await getWifiState();
        if (mounted.current) setWifiState(next);
        const joined = next.connected && next.ssid === ssid;
        toast(joined ? `Connected to ${ssid}` : `Not connected to ${ssid} yet`, {
          icon: joined ? 'wifi' : 'x',
          ms: 2400,
        });
        return true;
      }),
    [guard, toast],
  );

  const leaveWifi = useCallback(() => guard('Wi-Fi disconnect', () => disconnectWifi()), [guard]);

  const forgetWifi = useCallback(
    async (ssid: string) => {
      if (!confirmClick(ssid)) {
        toast(`Click again to forget ${ssid}`, { icon: 'trash', ms: 2200 });
        return;
      }
      await guard('Forget network', async () => {
        await deleteWifiProfile(ssid);
        toast(`Removed “${ssid}”`, { icon: 'trash', ms: 1800 });
      });
    },
    [confirmClick, guard, toast],
  );

  const addWifi = useCallback(
    async (ssid: string, password: string): Promise<string | null> => {
      try {
        const res = await addAndConnectWifi(ssid, password);
        if (!res.success) return res.message || 'Connection failed';
        toast(`Connected to ${ssid}`, { icon: 'wifi', ms: 2200 });
        window.setTimeout(() => void refresh(), 1500);
        return null;
      } catch (error) {
        console.warn('[bento] could not add Wi-Fi network', error);
        return 'Failed to configure the network profile';
      }
    },
    [refresh, toast],
  );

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
      forgetWifi,
      addWifi,
      toggleDevice,
    }),
    [
      wifi,
      bt,
      saver,
      refresh,
      setWifi,
      setBt,
      toggleSaver,
      joinWifi,
      leaveWifi,
      forgetWifi,
      addWifi,
      toggleDevice,
    ],
  );
}
