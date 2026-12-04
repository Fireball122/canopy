import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type AudioDeviceInfo,
  listAudioDevices,
  setDefaultAudioDevice,
} from '../../../../services/hostBridge';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { useMediaState } from '../media-state';
import { glyphForApp, useSessions } from '../sessions';
import { useBentoTheme } from '../theme';
import { useToast } from '../toast';
import type { CssVars } from '../types';
import { Chip, Hd, Seg, Slider, Viz } from '../ui';
import { MediaControls, SeekRow } from '../widgets/media';
import { ChannelIcon, useChannels } from '../widgets/mixer';

const LINE_HEIGHT = 34;

export type MediaView = 'lyrics' | 'mixer' | 'devices';

type Flow = AudioDeviceInfo['flow'];

interface DeviceList {
  devices: AudioDeviceInfo[];
  loading: boolean;
  failed: boolean;
}

/** Output or input endpoints from the host, with the default one switchable. */
function useDevices(flow: Flow, enabled: boolean) {
  const toast = useToast();
  const { setDeviceName } = useSessions();
  const [state, setState] = useState<DeviceList>({ devices: [], loading: true, failed: false });
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const devices = await listAudioDevices(flow);
      if (alive.current) setState({ devices, loading: false, failed: false });
    } catch (error) {
      console.warn(`[bento] ${flow} devices unavailable`, error);
      if (alive.current) setState({ devices: [], loading: false, failed: true });
    }
  }, [flow]);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  const choose = useCallback(
    async (device: AudioDeviceInfo) => {
      try {
        if (!(await setDefaultAudioDevice(device.id)))
          throw new Error('Windows refused the switch');
        if (flow === 'render') setDeviceName(device.name);
        toast(`${flow === 'render' ? 'Output' : 'Input'} · ${device.name}`, {
          icon: flow === 'render' ? 'volume' : 'mic',
          ms: 1800,
        });
      } catch (error) {
        console.warn('[bento] could not change the default audio device', error);
        toast(`Could not switch to ${device.name}`, { icon: 'x' });
      }
      await refresh();
    },
    [flow, refresh, setDeviceName, toast],
  );

  return { ...state, choose };
}

function DeviceGroup({ flow, enabled }: { flow: Flow; enabled: boolean }) {
  const { devices, loading, failed, choose } = useDevices(flow, enabled);
  const output = flow === 'render';
  const icon: IconName = output ? 'volume' : 'mic';
  return (
    <div className="dv-g">
      <div className="dv-h">
        <Icon name={icon} />
        {output ? 'Output' : 'Input'}
      </div>
      {loading ? <div className="ls-empty">Reading devices…</div> : null}
      {failed ? <div className="ls-empty">Could not read audio devices.</div> : null}
      {!loading && !failed && devices.length === 0 ? (
        <div className="ls-empty">No {output ? 'output' : 'input'} devices reported.</div>
      ) : null}
      {devices.map((device) => (
        <button
          key={device.id}
          type="button"
          className={device.is_default ? 'dv on' : 'dv'}
          aria-pressed={device.is_default}
          title={device.is_default ? `${device.name} (default)` : `Use ${device.name}`}
          onClick={() => {
            if (!device.is_default) void choose(device);
          }}
        >
          <span className="dv-r" />
          <span className="dv-n">{device.name}</span>
          {device.is_default ? <Chip ac>Default</Chip> : null}
        </button>
      ))}
    </div>
  );
}

function MixerView() {
  const channels = useChannels(8);
  const { sessions } = useSessions();
  return (
    <div className="mxv scroll">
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
      {sessions.length === 0 ? (
        <div className="ls-empty">No app is playing audio right now.</div>
      ) : null}
    </div>
  );
}

export function MediaTab({ view, onView }: { view: MediaView; onView: (view: MediaView) => void }) {
  const media = useMediaState();
  const theme = useBentoTheme();
  const sessions = useLive((p) => p.media.sessions);
  const onSelectSession = useLive((p) => p.onSelectSession);
  const lyricsBox = useRef<HTMLDivElement>(null);
  const [boxHeight, setBoxHeight] = useState(0);

  // The lyrics pane only exists in the lyrics view; re-attach the observer whenever it appears.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `view` toggles the observed element
  useEffect(() => {
    const box = lyricsBox.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setBoxHeight(box.clientHeight));
    observer.observe(box);
    setBoxHeight(box.clientHeight);
    return () => observer.disconnect();
  }, [view]);

  const hue: CssVars = { '--h': theme.album.h };
  const hasLyrics = media.lyrics.length > 0;
  const lyricsShift: CssVars = {
    transform: `translateY(${boxHeight / 2 - LINE_HEIGHT / 2 - (hasLyrics ? media.lyricIndex : 0) * LINE_HEIGHT}px)`,
  };
  const source =
    media.source || sessions?.find((s) => s.is_current)?.app_name || media.lyricsLabel || 'Media';
  const queue = sessions ?? [];

  return (
    <div className="mv">
      <div className="card mv-l" style={hue}>
        <div className="mv-art">
          <div className="disc" />
          <Viz kind="ring" className="viz-ring" />
        </div>
        <div className="md-title">{media.title}</div>
        <div className="md-artist">
          {media.artist}
          {media.album ? ` • ${media.album}` : ''}
        </div>
        <div className="md-seek mv-seek">
          <SeekRow media={media} />
        </div>
        <div className="md-ctl mv-ctl">
          <MediaControls media={media} />
        </div>
      </div>
      <div className="card mv-r" style={hue}>
        <Hd
          icon="music"
          label={<span className="mv-src">{source}</span>}
          sp={
            <Seg
              variant="sm"
              label="Media view"
              value={view}
              onChange={onView}
              options={[
                { value: 'lyrics', label: 'Lyrics' },
                { value: 'mixer', label: 'Mixer' },
                { value: 'devices', label: 'Devices' },
              ]}
            />
          }
        />
        {view === 'lyrics' ? (
          <div className="lyr" ref={lyricsBox}>
            <div className="lyr-in" style={lyricsShift}>
              {hasLyrics ? (
                media.lyrics.map((line, i) => (
                  <p
                    key={`${i}-${line.time}`}
                    className={
                      i === media.lyricIndex ? 'cur' : i === media.lyricIndex + 1 ? 'nx' : undefined
                    }
                    onClick={() => media.seek(line.time + 0.01)}
                  >
                    {line.text}
                  </p>
                ))
              ) : (
                <p className="cur">
                  {media.lyricsLabel === 'Searching…'
                    ? 'Searching for lyrics…'
                    : 'No synced lyrics for this track'}
                </p>
              )}
            </div>
          </div>
        ) : null}
        {view === 'mixer' ? <MixerView /> : null}
        {view === 'devices' ? (
          <div className="dvs scroll">
            <DeviceGroup flow="render" enabled />
            <DeviceGroup flow="capture" enabled />
          </div>
        ) : null}
        {view === 'lyrics' ? <Viz kind="bars" count={40} gap={4} className="mv-bars" /> : null}
        <div className="q scroll">
          {queue.length === 0 ? (
            <div className="q-i on">
              <i className="qi">
                <Icon name="music" />
              </i>
              <div>
                <b>{media.title}</b>
                <small>{media.artist || 'Now playing'}</small>
              </div>
            </div>
          ) : (
            queue.map((session) => {
              const glyph: IconName = glyphForApp(session.app_name);
              return (
                <button
                  key={session.id}
                  type="button"
                  className={session.is_current ? 'q-i on' : 'q-i'}
                  title={`Play from ${session.app_name}`}
                  onClick={() => onSelectSession(session.id)}
                >
                  <i className="qi">
                    <Icon name={glyph === 'volume' ? 'music' : glyph} />
                  </i>
                  <div>
                    <b>{session.title || session.app_name}</b>
                    <small>{session.artist || session.app_name}</small>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
