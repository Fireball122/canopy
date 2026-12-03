import { useMemo } from 'react';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { glyphForApp, useSessions } from '../sessions';
import { Chip, Hd, Slider } from '../ui';
import { useThrottled } from '../util';

interface Channel {
  key: string;
  name: string;
  icon: IconName;
  /** 0..100 */
  level: number;
  set: (level: number) => void;
}

/** Master + the loudest app sessions + microphone, all wired to the real endpoints. */
function useChannels(): Channel[] {
  const volume = useLive((p) => p.volume);
  const onVolume = useLive((p) => p.onVolumeChange);
  const micVolume = useLive((p) => p.micVolume);
  const micMuted = useLive((p) => p.micMuted);
  const onMic = useLive((p) => p.onMicLevelChange);
  const { sessions, setVolume } = useSessions();
  const writeMaster = useThrottled(onVolume, 60);
  const writeMic = useThrottled(onMic, 60);

  return useMemo(() => {
    const apps = [...sessions]
      .sort((a, b) => Number(b.is_active) - Number(a.is_active))
      .slice(0, 4)
      .map<Channel>((s) => ({
        key: s.id,
        name: s.name,
        icon: glyphForApp(s.name),
        level: s.muted ? 0 : s.volume,
        set: (level) => setVolume(s.id, level),
      }));
    return [
      { key: 'master', name: 'Master', icon: 'volume', level: volume, set: writeMaster },
      ...apps,
      {
        key: 'mic',
        name: 'Microphone',
        icon: micMuted ? 'mic-off' : 'mic',
        level: micMuted ? 0 : micVolume,
        set: writeMic,
      },
    ];
  }, [sessions, volume, micVolume, micMuted, setVolume, writeMaster, writeMic]);
}

export function MixerWidget() {
  const channels = useChannels();
  const { deviceName } = useSessions();
  // Compact sizes show up to four strips; the L list carries every channel.
  const strips = channels.slice(0, 4);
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
            <Icon name={c.icon} />
          </div>
        ))}
      </div>
      <div className="mx-l v-L">
        {channels.map((c) => (
          <div key={c.key} className="mx-r">
            <Icon name={c.icon} />
            <span>{c.name}</span>
            <b>{Math.round(c.level)}</b>
            <Slider
              label={`${c.name} volume`}
              value={c.level / 100}
              onChange={(v) => c.set(Math.round(v * 100))}
            />
          </div>
        ))}
      </div>
    </>
  );
}
