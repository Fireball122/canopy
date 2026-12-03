import type React from 'react';
import { useEffect, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  type AudioSessionEntry,
  getAudioSessions,
  setAudioSessionVolume,
} from '../../../../services/hostBridge';
import { useThrottled } from '../hooks';
import { Ic, type IconName } from '../icons';
import { Slider } from '../Slider';
import type { AuroraHandlers } from '../shared';

interface MixerProps {
  /** Poll the audio sessions only while the mixer is on screen. */
  active: boolean;
  volume: number;
  micVolume: number;
  micMuted: boolean;
  brightness: number;
  handlers: AuroraHandlers;
}

interface Flavour {
  color: string;
  icon: IconName;
}

const FLAVOURS: Array<[RegExp, Flavour]> = [
  [/spotify/i, { color: '#1db954', icon: 'music' }],
  [/music|vlc|foobar|tidal|deezer|itunes|feishin/i, { color: '#e0607a', icon: 'music' }],
  [/brave|chrome|edge|firefox|opera|vivaldi|browser/i, { color: '#fb542b', icon: 'compass' }],
  [/discord|teams|zoom|slack|telegram|whatsapp/i, { color: '#5865f2', icon: 'chat' }],
  [/game|steam|epic|riot|battle/i, { color: '#3aa0e8', icon: 'cpu' }],
];

function flavourFor(name: string): Flavour {
  return FLAVOURS.find(([re]) => re.test(name))?.[1] ?? { color: '#8a94a6', icon: 'bell' };
}

interface RowProps {
  label: string;
  value: number;
  color: string;
  icon: IconName;
  iconUrl?: string | null;
  note?: string;
  onChange: (v: number) => void;
}

const MixerRow: React.FC<RowProps> = ({ label, value, color, icon, iconUrl, note, onChange }) => {
  const [local, setLocal] = useState<number | null>(null);
  const send = useThrottled(onChange, 70);
  const shown = local ?? value;
  return (
    <div className="au-mx-row">
      <div
        className="ico"
        style={{
          background: `linear-gradient(145deg,${color},color-mix(in srgb,${color} 55%,#000))`,
        }}
      >
        {iconUrl ? <img src={iconUrl} alt="" /> : <Ic n={icon} />}
      </div>
      <div className="top">
        <span>{label}</span>
        <output>{note ?? Math.round(shown)}</output>
      </div>
      <Slider
        value={shown / 100}
        label={`${label} volume`}
        onInput={(v) => {
          setLocal(v * 100);
          send(Math.round(v * 100));
        }}
        onCommit={(v) => {
          setLocal(null);
          onChange(Math.round(v * 100));
        }}
      />
    </div>
  );
};

export const Mixer: React.FC<MixerProps> = ({
  active,
  volume,
  micVolume,
  micMuted,
  brightness,
  handlers,
}) => {
  const { settings } = useSettings();
  const [sessions, setSessions] = useState<AudioSessionEntry[]>([]);
  const [override, setOverride] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    const load = () => {
      getAudioSessions()
        .then((list) => {
          if (!live) return;
          setSessions(list);
          setOverride({});
        })
        .catch((err: unknown) => console.warn('[aurora] could not read audio sessions', err));
    };
    load();
    const id = window.setInterval(load, 2500);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [active]);

  return (
    <div className="au-mixer" aria-hidden={!active}>
      <MixerRow
        label="System volume"
        value={volume}
        color="#7a8cff"
        icon="vol"
        onChange={handlers.onVolumeChange}
      />
      {sessions.map((s) => {
        const f = flavourFor(s.name);
        return (
          <MixerRow
            key={s.id}
            label={s.name}
            value={override[s.id] ?? s.volume}
            color={f.color}
            icon={f.icon}
            iconUrl={s.icon_data_url}
            onChange={(v) => {
              setOverride((prev) => ({ ...prev, [s.id]: v }));
              setAudioSessionVolume(s.id, v).catch((err: unknown) =>
                console.warn('[aurora] could not set session volume', err),
              );
            }}
          />
        );
      })}
      {sessions.length === 0 && <div className="au-mx-empty">No other apps are playing audio</div>}
      {settings.showMicSlider && (
        <MixerRow
          label="Microphone"
          value={micMuted ? 0 : micVolume}
          color="#e0607a"
          icon="mic"
          note={micMuted ? 'muted' : undefined}
          onChange={handlers.onMicLevelChange}
        />
      )}
      {settings.enableBrightnessSlider && (
        <MixerRow
          label="Brightness"
          value={brightness}
          color="#f2a23a"
          icon="sun"
          onChange={handlers.onBrightnessChange}
        />
      )}
    </div>
  );
};
