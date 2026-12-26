import type React from 'react';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  type AudioDeviceInfo,
  type AudioSessionEntry,
  getAudioSessions,
  listAudioDevices,
  mediaCycleRepeat,
  mediaToggleShuffle,
  setAudioSessionMute,
  setAudioSessionVolume,
  setDefaultAudioDevice,
} from '../../../../services/hostBridge';
import { drawBarsBig } from '../charts';
import { useActions, useData, useMeta, usePlay, usePosition } from '../context';
import { mixHex } from '../palettes';
import { LiveCanvas, Seek, Segs, Slider } from '../ui';
import { lyricIndexAt } from '../useLyrics';
import { fmtTime } from '../util';
import { usePoll, useVisible } from './shared';

function coverStyle(art: string | null, colors: string[], accent: string): CSSProperties {
  if (art) return { backgroundImage: `url("${art}")` };
  const c0 = colors[0] ?? accent;
  const c1 = colors[1] ?? mixHex(c0, '#ffffff', 0.25);
  const c2 = colors[2] ?? mixHex(c0, '#000000', 0.3);
  return {
    background: `radial-gradient(circle at 25% 20%,${c2},transparent 55%),radial-gradient(circle at 80% 85%,${c1},transparent 60%),linear-gradient(135deg,${c0},${mixHex(c0, '#000000', 0.6)})`,
  };
}

/* ── now playing (full) ── */
export const NowPlayingPane: React.FC = () => {
  const { media, resolvedArtwork, albumColors, isMusicPlaying, volume } = useData();
  const { accent } = useMeta();
  const position = usePosition();
  const { duration } = usePlay();
  const a = useActions();
  const [shuffle, setShuffle] = useState(Boolean(media.is_shuffle));
  const [repeat, setRepeat] = useState(media.auto_repeat ?? 0);
  useEffect(() => setShuffle(Boolean(media.is_shuffle)), [media.is_shuffle]);
  useEffect(() => setRepeat(media.auto_repeat ?? 0), [media.auto_repeat]);
  const sessions = media.sessions ?? [];
  const current = sessions.find((s) => s.is_current) ?? sessions[0];

  const doShuffle = () => {
    void mediaToggleShuffle()
      .then(setShuffle)
      .catch((err: unknown) => console.warn('[tiling] shuffle failed', err));
  };
  const doRepeat = () => {
    void mediaCycleRepeat()
      .then(setRepeat)
      .catch((err: unknown) => console.warn('[tiling] repeat failed', err));
  };
  const nextSession = () => {
    if (sessions.length < 2) return;
    const i = sessions.findIndex((s) => s.id === current?.id);
    const n = sessions[(i + 1) % sessions.length];
    a.selectSession(n.id);
    a.toast(`source → ${n.app_name}`, '♪');
  };

  return (
    <div className="col np">
      <div
        className={`cover${resolvedArtwork ? ' has-art' : ''}`}
        style={coverStyle(resolvedArtwork, albumColors, accent)}
      />
      <div className="row">
        <span className="tag">{isMusicPlaying ? '▶ playing' : '❚❚ paused'}</span>
        {sessions.length > 1 ? (
          <button
            type="button"
            className="tag it"
            tabIndex={-1}
            title="Switch media source"
            onClick={nextSession}
          >
            {current?.app_name ?? media.source_app ?? 'player'}
          </button>
        ) : (
          <span className="tag">{current?.app_name ?? media.source_app ?? 'player'}</span>
        )}
        <span className="chip vol-chip">{volume}%&nbsp;vol</span>
      </div>
      <div>
        <div className="ttl" style={{ fontSize: 21 }}>
          {media.title}
        </div>
        <div className="sub">{media.artist}</div>
        <div className="dim" style={{ fontSize: 11 }}>
          {media.album}
        </div>
      </div>
      <div className="seekrow">
        <span>{fmtTime(position)}</span>
        <Seek position={position} duration={duration} onSeek={a.seek} />
        <span>{duration > 0 ? fmtTime(duration) : '–:––'}</span>
      </div>
      <div className="ctl">
        <button
          type="button"
          className={`kb it${shuffle ? ' on' : ''}`}
          tabIndex={-1}
          aria-label="Shuffle"
          aria-pressed={shuffle}
          onClick={doShuffle}
        >
          ⇄
        </button>
        <button
          type="button"
          className="kb it"
          tabIndex={-1}
          aria-label="Previous track"
          onClick={a.prev}
        >
          ⏮
        </button>
        <button
          type="button"
          className="kb primary it"
          tabIndex={-1}
          aria-label={isMusicPlaying ? 'Pause' : 'Play'}
          onClick={a.playPause}
        >
          {isMusicPlaying ? '⏸' : '▶'}
        </button>
        <button
          type="button"
          className="kb it"
          tabIndex={-1}
          aria-label="Next track"
          onClick={a.next}
        >
          ⏭
        </button>
        <button
          type="button"
          className={`kb it${repeat ? ' on' : ''}`}
          tabIndex={-1}
          aria-label="Repeat"
          aria-pressed={repeat !== 0}
          title={repeat === 1 ? 'repeat track' : repeat === 2 ? 'repeat list' : 'repeat off'}
          onClick={doRepeat}
        >
          {repeat === 1 ? '↻¹' : '↻'}
        </button>
      </div>
    </div>
  );
};

/* ── spectrum ── */
export const SpectrumPane: React.FC = () => (
  <div className="cvw">
    <LiveCanvas draw={drawBarsBig} label="Audio spectrum, 40 bands" />
  </div>
);

/* ── lyrics ── */
export const LyricsPane: React.FC = () => {
  const { lyrics, lyricsStatus } = useData();
  const position = usePosition();
  const { settings } = useSettings();
  const a = useActions();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const timed = lyricsStatus === 'ready';
  const idx = lyricIndexAt(lyrics, position - settings.lyricOffsetMs / 1000);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-centre when the lyric set changes
  useLayoutEffect(() => {
    const box = boxRef.current;
    const list = listRef.current;
    if (!box || !list || !box.clientHeight) return;
    const line = list.children[Math.max(0, idx)] as HTMLElement | undefined;
    if (!line) return;
    list.style.transform = `translateY(${box.clientHeight / 2 - (line.offsetTop + line.offsetHeight / 2)}px)`;
  }, [idx, lyrics]);

  if (lyrics.length === 0) {
    return (
      <div className="empty">
        {lyricsStatus === 'loading' ? 'searching lrclib…' : 'no lyrics for this track'}
      </div>
    );
  }
  return (
    <div className="lyr" ref={boxRef}>
      <div className="lyr-l" ref={listRef}>
        {lyrics.map((l, i) => (
          <button
            key={`${l.time}-${l.text}`}
            type="button"
            tabIndex={-1}
            disabled={!timed}
            className={`ll${l.text.startsWith('[') ? ' sec' : ''}${timed && i === idx ? ' cur' : ''}${timed && i < idx ? ' past' : ''}`}
            onClick={() => a.seek(l.time + settings.lyricOffsetMs / 1000)}
          >
            {l.text}
          </button>
        ))}
      </div>
    </div>
  );
};

/* ── audio devices (default output / input) ── */
const DevicePicker: React.FC<{ flow: 'render' | 'capture'; visible: boolean }> = ({
  flow,
  visible,
}) => {
  const a = useActions();
  const [devices, setDevices] = useState<AudioDeviceInfo[] | null>(null);
  usePoll(visible, 4000, async () => setDevices(await listAudioDevices(flow)));

  const choose = async (dev: AudioDeviceInfo) => {
    if (dev.is_default) return;
    setDevices((list) => list?.map((d) => ({ ...d, is_default: d.id === dev.id })) ?? list);
    try {
      const ok = await setDefaultAudioDevice(dev.id);
      a.toast(
        ok
          ? `${flow === 'render' ? 'output' : 'input'} → ${dev.name}`
          : `could not switch to ${dev.name}`,
        ok ? '♪' : '!',
      );
      setDevices(await listAudioDevices(flow));
    } catch (err) {
      console.warn('[tiling] could not set audio device', err);
      a.toast(`could not switch to ${dev.name}`, '!');
      setDevices(await listAudioDevices(flow).catch(() => null));
    }
  };

  if (devices === null) return <div className="empty">reading devices…</div>;
  if (devices.length === 0) {
    return <div className="empty">no {flow === 'render' ? 'output' : 'input'} devices found</div>;
  }
  return (
    <>
      {devices.map((d) => (
        <button
          key={d.id}
          type="button"
          tabIndex={-1}
          className={`dev it${d.is_default ? ' on' : ''}`}
          aria-pressed={d.is_default}
          title={d.name}
          onClick={() => void choose(d)}
        >
          <span className="bx">{d.is_default ? '(•)' : '( )'}</span>
          <span className="nm">{d.name}</span>
          <span className="dim">{d.is_default ? 'default' : ''}</span>
        </button>
      ))}
    </>
  );
};

type MixTab = 'apps' | 'render' | 'capture';

/* ── mixer: per-app volume, default output, default input ── */
export const MixerPane: React.FC = () => {
  const { volume } = useData();
  const a = useActions();
  const [ref, visible] = useVisible<HTMLDivElement>();
  const [tab, setTab] = useState<MixTab>('apps');
  const [sessions, setSessions] = useState<AudioSessionEntry[]>([]);

  usePoll(visible && tab === 'apps', 2000, async () => {
    setSessions(await getAudioSessions());
  });

  const patch = (id: string, change: Partial<AudioSessionEntry>) =>
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...change } : s)));
  const fail = (what: string) => (err: unknown) => {
    console.warn(`[tiling] ${what} failed`, err);
    a.toast(`${what} failed`, '!');
  };

  return (
    <div className="mix" ref={ref}>
      <div className="row it mix-tabs">
        <Segs<MixTab>
          name="mixer view"
          value={tab}
          options={[
            { value: 'apps', label: 'apps' },
            { value: 'render', label: 'output' },
            { value: 'capture', label: 'input' },
          ]}
          onChange={setTab}
        />
      </div>
      {tab !== 'apps' ? <DevicePicker key={tab} flow={tab} visible={visible} /> : null}
      {tab === 'apps' && sessions.length === 0 ? (
        <div className="empty">no apps are playing audio</div>
      ) : null}
      {tab === 'apps'
        ? sessions.map((s) => (
            <div key={s.id} className={`mixr it${s.muted ? ' m' : ''}`}>
              <span className="mn" title={s.name}>
                {s.name}
              </span>
              <Slider
                value={Math.round(s.volume)}
                min={0}
                max={100}
                step={5}
                label={`${s.name} volume`}
                onChange={(v) => {
                  patch(s.id, { volume: v });
                  setAudioSessionVolume(s.id, v).catch(fail('app volume'));
                }}
              />
              <span className="mv">{Math.round(s.volume)}%</span>
              <button
                type="button"
                className="mm"
                tabIndex={-1}
                aria-label={`${s.muted ? 'Unmute' : 'Mute'} ${s.name}`}
                onClick={() => {
                  patch(s.id, { muted: !s.muted });
                  setAudioSessionMute(s.id, !s.muted).catch(fail('app mute'));
                }}
              >
                ♪
              </button>
            </div>
          ))
        : null}
      <div className="hr" />
      <div className={`mixr it${volume === 0 ? ' m' : ''}`}>
        <span className="mn acc">master</span>
        <Slider
          value={volume}
          min={0}
          max={100}
          step={5}
          label="Master volume"
          onChange={a.setVolume}
        />
        <span className="mv">{volume}%</span>
        <button
          type="button"
          className="mm"
          tabIndex={-1}
          aria-label="Toggle mute"
          onClick={a.toggleMute}
        >
          ♪
        </button>
      </div>
    </div>
  );
};
