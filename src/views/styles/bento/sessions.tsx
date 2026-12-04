import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  type AudioSessionEntry,
  getAudioSessions,
  listAudioDevices,
  setAudioSessionMute,
  setAudioSessionVolume,
} from '../../../services/hostBridge';
import type { IconName } from './icons';
import type { ToastFn } from './toast';
import { useThrottled } from './util';

export interface Sessions {
  sessions: AudioSessionEntry[];
  /** Default render device; empty until the host reports one. */
  deviceName: string;
  setVolume: (id: string, level: number) => void;
  setMuted: (id: string, muted: boolean) => void;
  /** Lets the device picker keep the mixer header in step after a switch. */
  setDeviceName: (name: string) => void;
}

export const SessionContext = createContext<Sessions | null>(null);

export function useSessions(): Sessions {
  const sessions = useContext(SessionContext);
  if (!sessions) {
    throw new Error('useSessions must be used inside <SessionContext.Provider>');
  }
  return sessions;
}

const POLL_MS = 3000;

/** Per-app audio sessions (mixer) plus the default render device name. */
export function useSessionsState(active: boolean, toast: ToastFn): Sessions {
  const [sessions, setSessions] = useState<AudioSessionEntry[]>([]);
  const [deviceName, setDeviceName] = useState('');

  useEffect(() => {
    let live = true;
    listAudioDevices('render')
      .then((devices) => {
        const current = devices.find((d) => d.is_default);
        if (live && current) setDeviceName(current.name);
      })
      .catch((error: unknown) => console.warn('[bento] audio devices unavailable', error));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    let live = true;
    const poll = () => {
      getAudioSessions()
        .then((list) => {
          if (live) setSessions(list);
        })
        .catch((error: unknown) => console.warn('[bento] audio sessions unavailable', error));
    };
    poll();
    const id = window.setInterval(poll, POLL_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [active]);

  const write = useThrottled((id: string, level: number) => {
    setAudioSessionVolume(id, level).catch((error: unknown) =>
      console.warn('[bento] could not set session volume', error),
    );
  }, 70);

  const setVolume = useCallback(
    (id: string, level: number) => {
      setSessions((list) => list.map((s) => (s.id === id ? { ...s, volume: level } : s)));
      write(id, level);
    },
    [write],
  );

  const setMuted = useCallback(
    (id: string, muted: boolean) => {
      setSessions((list) => list.map((s) => (s.id === id ? { ...s, muted } : s)));
      setAudioSessionMute(id, muted).catch((error: unknown) => {
        console.warn('[bento] could not change session mute', error);
        setSessions((list) => list.map((s) => (s.id === id ? { ...s, muted: !muted } : s)));
        toast('Could not change that app’s mute', { icon: 'x' });
      });
    },
    [toast],
  );

  return useMemo(
    () => ({ sessions, deviceName, setDeviceName, setVolume, setMuted }),
    [sessions, deviceName, setVolume, setMuted],
  );
}

/** Glyph for a process name in the mixer / process lists. */
export function glyphForApp(name: string): IconName {
  const n = name.toLowerCase();
  if (/spotify|music|itunes|foobar|musicbee|feishin|vlc|tidal/.test(n)) return 'music';
  if (/chrome|brave|edge|firefox|opera|vivaldi|browser/.test(n)) return 'compass';
  if (/discord|teams|zoom|slack|skype|telegram/.test(n)) return 'headphones';
  if (/code|studio|devenv|idea|rider|cursor|terminal|powershell|cmd/.test(n)) return 'code';
  if (/steam|game|epic|valorant|league|minecraft/.test(n)) return 'gamepad';
  if (/canopy/.test(n)) return 'layout';
  return 'volume';
}
