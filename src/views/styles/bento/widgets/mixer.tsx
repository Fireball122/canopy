import { useMemo } from 'react';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { glyphForApp, useSessions } from '../sessions';
import { Chip, Hd, Slider } from '../ui';
import { useThrottled } from '../util';

export interface Channel {
  key: string;
  name: string;
  icon: IconName;
  /** 0..100 */
  level: number;
  set: (level: number) => void;
  /** Present when the channel can be muted from the icon. */
  toggleMute?: () => void;
  muted?: boolean;
  /** Shown only in the full list (the compact strips are for audio). */
  listOnly?: boolean;
}

/** Master + microphone + the loudest app sessions (+ brightness in the list), on the real endpoints. */
export function useChannels(maxApps = 4): Channel[] {
  const volume = useLive((p) => p.volume);
  const onVolume = useLive((p) => p.onVolumeChange);
  const micVolume = useLive((p) => p.micVolume);
  const micMuted = useLive((p) => p.micMuted);
  const onMic = useLive((p) => p.onMicLevelChange);
  const onMicMute = useLive((p) => p.onMicMuteToggle);
  const brightness = useLive((p) => p.brightness);
  const onBrightness = useLive((p) => p.onBrightnessChange);
  const { sessions, setVolume, setMuted } = useSessions();
  const writeMaster = useThrottled(onVolume, 60);
  const writeMic = useThrottled(onMic, 60);
  const writeBrightness = useThrottled(onBrightness, 80);

  return useMemo(() => {
    const apps = [...sessions]
      .sort((a, b) => Number(b.is_active) - Number(a.is_active))
      .slice(0, maxApps)
      .map<Channel>((s) => ({
        key: s.id,
        name: s.name,
        icon: s.muted ? 'mute' : glyphForApp(s.name),
        level: s.muted ? 0 : s.volume,
        set: (level) => {
          if (s.muted) setMuted(s.id, false);
          setVolume(s.id, level);
        },
        toggleMute: () => setMuted(s.id, !s.muted),
        muted: s.muted,
      }));
    return [
      { key: 'master', name: 'Master', icon: 'volume', level: volume, set: writeMaster },
      {
        key: 'mic',
        name: 'Microphone',
        icon: micMuted ? 'mic-off' : 'mic',
        level: micMuted ? 0 : micVolume,
        set: writeMic,
        toggleMute: onMicMute,
        muted: micMuted,
      },
      ...apps,
      {
        key: 'brightness',
        name: 'Brightness',
        icon: 'sun',
        level: brightness,
        set: writeBrightness,
        listOnly: true,
      },
    ];
  }, [
    sessions,
    volume,
    micVolume,
    micMuted,
    brightness,
    onMicMute,
    setVolume,
    setMuted,
    writeMaster,
    writeMic,
    writeBrightness,
    maxApps,
  ]);
}

export function ChannelIcon({ channel }: { channel: Channel }) {
  if (!channel.toggleMute) return <Icon name={channel.icon} />;
  return (
    <button
      type="button"
      className={channel.muted ? 'mx-m on' : 'mx-m'}
      aria-pressed={channel.muted}
      aria-label={`${channel.muted ? 'Unmute' : 'Mute'} ${channel.name}`}
      title={`${channel.muted ? 'Unmute' : 'Mute'} ${channel.name}`}
      onClick={channel.toggleMute}
    >
      <Icon name={channel.icon} />
    </button>
  );
}

export function MixerWidget() {
  const channels = useChannels();
  const { deviceName } = useSessions();
  // Compact sizes show up to four audio strips; the L list carries every channel.
  const strips = channels.filter((c) => !c.listOnly).slice(0, 4);
  return (
    <>
      <Hd
        icon="volume"
        label="Mixer"
        sp={deviceName ? <Chip ac>{deviceName}</Chip> : undefined}
        spClass="v-L"
      />
      <div className="mx v-SM">
        {strips.map((c, i) => (
          <div key={c.key} className={i > 1 ? 'mx-c v-M' : 'mx-c'}>
            <b>{Math.round(c.level)}</b>
            <Slider
              orientation="v"
              label={`${c.name} volume`}
              value={c.level / 100}
              onChange={(v) => c.set(Math.round(v * 100))}
            />
            <ChannelIcon channel={c} />
          </div>
        ))}
      </div>
      <div className="mx-l v-L">
        {channels.map((c) => (
          <div key={c.key} className="mx-r">
            <ChannelIcon channel={c} />
            <span>{c.name}</span>
            <b>{Math.round(c.level)}</b>
            <Slider
              label={`${c.name} volume`}
              value={c.level / 100}
              onChange={(v) => c.set(Math.round(v * 100))}
            />
          </div>
        ))}
        {channels.length <= 3 ? <div className="ls-empty">No app is playing audio.</div> : null}
      </div>
    </>
  );
}
