import { useCallback, useEffect, useRef, useState } from 'react';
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
import { drawAmbient } from '../canvasFx';
import { useIsland } from '../context';
import { Icon } from '../icons';
import { type CssVars, clamp, fmtTime, warn } from '../model';
import { errText, reportFail } from '../notices';
import { Seg } from '../Seg';
import { Slider } from '../Slider';
import { lyricIndexAt } from '../useLyrics';
import { useSeek } from '../useSeek';

type MediaView = 'lyrics' | 'mixer';
const LINE_H = 46;
const MIX_COLORS = ['#1db954', '#5865f2', '#fb542b', '#2f8fe0', '#8d99a6', '#b69cff', '#e6b450'];

const VIEW_OPTIONS = [
  { value: 'lyrics', label: 'Lyrics' },
  { value: 'mixer', label: 'Mixer' },
] as const;

interface SceneProps {
  active: boolean;
}

function sessionLabel(name: string): string {
  return (
    name
      .replace(/\.exe$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'App'
  );
}

function sessionColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return MIX_COLORS[h % MIX_COLORS.length];
}

export const MediaScene = ({ active }: SceneProps) => {
  const { settings } = useSettings();
  const {
    data,
    actions,
    track,
    lyrics,
    audio,
    accent,
    scale,
    mode,
    getTime,
    seekTo,
    registerFrame,
    setMasterVolume,
    notify,
  } = useIsland();
  const [view, setView] = useState<MediaView>('lyrics');
  const [popOpen, setPopOpen] = useState(false);
  const [devOpen, setDevOpen] = useState(false);
  const [devices, setDevices] = useState<{ out: AudioDeviceInfo[]; inp: AudioDeviceInfo[] } | null>(
    null,
  );
  const [shuffle, setShuffle] = useState(Boolean(data.media.is_shuffle));
  const [repeat, setRepeat] = useState(data.media.auto_repeat ?? 0);
  const [sessions, setSessions] = useState<AudioSessionEntry[]>([]);
  const ambientRef = useRef<HTMLCanvasElement>(null);
  const vpRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const lastIdx = useRef(-2);
  const mixLock = useRef(0);
  const seek = useSeek(active);
  const duration = track.duration;
  const visible = active && mode === 'full';
  const { lines, synced } = lyrics;
  const mediaSessions = data.media.sessions ?? [];

  useEffect(() => setShuffle(Boolean(data.media.is_shuffle)), [data.media.is_shuffle]);
  useEffect(() => setRepeat(data.media.auto_repeat ?? 0), [data.media.auto_repeat]);
  useEffect(() => {
    if (!visible) {
      setPopOpen(false);
      setDevOpen(false);
    }
  }, [visible]);

  /* lyric layout: centre the active line, blur by distance, sweep fill across it */
  const layout = useCallback(
    (force: boolean) => {
      const col = colRef.current;
      const vp = vpRef.current;
      if (!col || !vp || lines.length === 0) return;
      const offset = (settings.lyricOffsetMs ?? 0) / 1000;
      const t = getTime() - offset;
      const idx = Math.max(0, lyricIndexAt(lines, t));
      if (idx !== lastIdx.current || force) {
        lastIdx.current = idx;
        const h = vp.clientHeight || 200;
        col.style.transform = `translateY(${h / 2 - (idx * LINE_H + LINE_H / 2)}px)`;
        for (let i = 0; i < col.children.length; i++) {
          const el = col.children[i] as HTMLElement;
          el.dataset.d = String(Math.min(4, Math.abs(i - idx)));
          el.classList.toggle('on', synced && i === idx);
          el.classList.toggle('past', synced && i < idx);
          if (i !== idx) el.style.removeProperty('--p');
        }
      }
      const el = col.children[idx] as HTMLElement | undefined;
      if (el && synced) {
        const a = lines[idx].time;
        const b = lines[idx + 1]?.time ?? Math.max(a + 4, duration);
        el.style.setProperty('--p', `${clamp((t - a) / (b - a), 0, 1) * 100}%`);
      }
    },
    [lines, synced, getTime, duration, settings.lyricOffsetMs],
  );

  // new lyrics → snap into place without animating the column
  useEffect(() => {
    const col = colRef.current;
    lastIdx.current = -2;
    if (!col) return;
    col.style.transition = 'none';
    layout(true);
    const raf = requestAnimationFrame(() => {
      col.style.transition = '';
    });
    return () => cancelAnimationFrame(raf);
  }, [layout]);

  useEffect(() => {
    if (!visible) return;
    lastIdx.current = -2;
    let n = 0;
    return registerFrame(() => {
      if (view === 'lyrics' && ambientRef.current) {
        const q = (window.devicePixelRatio || 1) * scale.current;
        drawAmbient(ambientRef.current, audio.current.fft, accent.current, q);
      }
      n += 1;
      if (n % 3 === 0 && view === 'lyrics') layout(false);
    });
  }, [visible, view, registerFrame, layout, scale, audio, accent]);

  /* per-app mixer */
  useEffect(() => {
    if (!visible || view !== 'mixer') return;
    let alive = true;
    const poll = async () => {
      if (Date.now() < mixLock.current) return;
      try {
        const list = await getAudioSessions();
        if (alive && Date.now() >= mixLock.current) setSessions(list.slice(0, 5));
      } catch (err) {
        warn('audio sessions unavailable', err);
      }
    };
    void poll();
    const id = window.setInterval(poll, 1200);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [visible, view]);

  const setSessionVolume = (entry: AudioSessionEntry, v: number) => {
    const level = Math.round(v * 100);
    mixLock.current = Date.now() + 1500;
    setSessions((prev) => prev.map((s) => (s.id === entry.id ? { ...s, volume: level } : s)));
    setAudioSessionVolume(entry.id, level).catch((err: unknown) => {
      warn('could not set session volume', err);
      reportFail(notify, "Couldn't set app volume", errText(err), 'headphones');
    });
  };

  const toggleSessionMute = (entry: AudioSessionEntry) => {
    const muted = !entry.muted;
    mixLock.current = Date.now() + 1500;
    setSessions((prev) => prev.map((s) => (s.id === entry.id ? { ...s, muted } : s)));
    setAudioSessionMute(entry.id, muted).catch((err: unknown) => {
      warn('could not mute session', err);
      setSessions((prev) => prev.map((s) => (s.id === entry.id ? { ...s, muted: !muted } : s)));
      reportFail(notify, `Couldn't ${muted ? 'mute' : 'unmute'} app`, errText(err), 'headphones');
    });
  };

  const toggleShuffle = () => {
    setShuffle((on) => !on);
    mediaToggleShuffle()
      .then((next) => {
        if (typeof next === 'boolean') setShuffle(next);
      })
      .catch((err: unknown) => {
        warn('could not toggle shuffle', err);
        setShuffle((on) => !on);
        reportFail(notify, "Couldn't toggle shuffle", errText(err), 'shuffle');
      });
  };
  const cycleRepeat = () => {
    setRepeat((r) => (r + 1) % 3);
    mediaCycleRepeat()
      .then(setRepeat)
      .catch((err: unknown) => {
        warn('could not cycle repeat', err);
        setRepeat((r) => (r + 2) % 3);
        reportFail(notify, "Couldn't change repeat mode", errText(err), 'repeat');
      });
  };

  /* audio output / input devices */
  useEffect(() => {
    if (!devOpen) return;
    let alive = true;
    Promise.all([listAudioDevices('render'), listAudioDevices('capture')])
      .then(([out, inp]) => {
        if (alive) setDevices({ out, inp });
      })
      .catch((err: unknown) => {
        warn('audio devices unavailable', err);
        if (alive) {
          setDevices({ out: [], inp: [] });
          reportFail(notify, 'Audio devices unavailable', errText(err), 'headphones');
        }
      });
    return () => {
      alive = false;
    };
  }, [devOpen, notify]);

  const chooseDevice = async (dev: AudioDeviceInfo) => {
    try {
      if (!(await setDefaultAudioDevice(dev.id))) throw new Error('The host rejected the device');
      const [out, inp] = await Promise.all([
        listAudioDevices('render'),
        listAudioDevices('capture'),
      ]);
      setDevices({ out, inp });
      setDevOpen(false);
    } catch (err) {
      warn('could not switch audio device', err);
      reportFail(notify, `Couldn't switch to ${dev.name}`, errText(err), 'headphones');
    }
  };

  return (
    <div className="media">
      <div className="m-art">
        <div className={`art-sq${track.artwork ? ' has-art' : ''}`} />
        <div className="src-wrap">
          <button
            type="button"
            className="src-chip"
            aria-haspopup="listbox"
            aria-expanded={popOpen}
            onClick={() => mediaSessions.length > 1 && setPopOpen((o) => !o)}
          >
            <Icon name="radio" size={14} />
            {track.source}
            <Icon name="chev" size={13} />
          </button>
          <div
            className={`src-pop${popOpen ? ' open' : ''}`}
            role="listbox"
            aria-label="Media sources"
          >
            {mediaSessions.map((s) => (
              <button
                type="button"
                key={s.id}
                role="option"
                aria-selected={s.is_current}
                className={s.is_current ? 'on' : undefined}
                onClick={() => {
                  actions.selectSession(s.id);
                  setPopOpen(false);
                }}
              >
                <Icon name={s.is_playing ? 'music' : 'radio'} size={13} />
                <span>
                  {s.app_name} · {s.title || 'Idle'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="m-main">
        <div className="m-head">
          <div>
            <h2>{track.title}</h2>
            <p>{[track.artist, track.album].filter(Boolean).join(' · ') || '—'}</p>
          </div>
          <div className="m-tools">
            <div className="dev-wrap">
              <button
                type="button"
                className="rbtn sm"
                aria-label="Audio devices"
                aria-haspopup="listbox"
                aria-expanded={devOpen}
                title="Audio output & input"
                onClick={() => {
                  setPopOpen(false);
                  setDevOpen((o) => !o);
                }}
              >
                <Icon name="headphones" size={14} />
              </button>
              <div
                className={`src-pop dev${devOpen ? ' open' : ''}`}
                role="group"
                aria-label="Audio devices"
              >
                {devices === null ? (
                  <div className="pop-note">Loading devices…</div>
                ) : (
                  (
                    [
                      ['Output', devices.out],
                      ['Input', devices.inp],
                    ] as const
                  ).map(([label, list]) => (
                    <div key={label} className="pop-sec">
                      <small>{label}</small>
                      {list.length === 0 ? (
                        <div className="pop-note">No devices</div>
                      ) : (
                        list.map((d) => (
                          <button
                            type="button"
                            key={d.id}
                            className={d.is_default ? 'on' : undefined}
                            aria-pressed={d.is_default}
                            onClick={() => void chooseDevice(d)}
                          >
                            <Icon
                              name={d.is_default ? 'check' : label === 'Input' ? 'mic' : 'vol'}
                              size={13}
                            />
                            <span>{d.name}</span>
                          </button>
                        ))
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
            <Seg label="Media view" options={VIEW_OPTIONS} value={view} onChange={setView} />
          </div>
        </div>
        <div className={`m-view${view === 'mixer' ? ' mixer' : ''}`}>
          <canvas className="m-viz" ref={ambientRef} aria-hidden="true" tabIndex={-1} />
          <div className="ly-vp" ref={vpRef}>
            {lines.length === 0 ? (
              <div className="ly-empty">
                <Icon name="mic2" size={22} />
                {lyrics.label}
                <small>
                  {track.hasTrack
                    ? 'Synced lyrics appear here when found'
                    : 'Play something to begin'}
                </small>
              </div>
            ) : (
              <div className="ly-col" ref={colRef}>
                {lines.map((line, i) => (
                  <button
                    type="button"
                    key={`${i}-${line.time}`}
                    className="ly"
                    data-d={Math.min(4, i)}
                    tabIndex={-1}
                    disabled={!synced}
                    onClick={() => seekTo(line.time + 0.01)}
                  >
                    <span>{line.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mix">
            <div className="card mx" style={{ '--bc': '#74a86c' } as CssVars}>
              <div className="mx-badge">M</div>
              <Slider
                variant="vertical"
                label="Master volume"
                value={clamp(data.volume / 100, 0, 1)}
                onChange={(v) => setMasterVolume(v * 100, 'ui')}
              />
              <output>{Math.round(data.volume)}%</output>
              <span>Master</span>
            </div>
            {sessions.map((s) => {
              const name = sessionLabel(s.name);
              const style: CssVars = { '--bc': sessionColor(name) };
              return (
                <div className="card mx" style={style} key={s.id}>
                  <button
                    type="button"
                    className={`mx-badge${s.muted ? ' muted' : ''}`}
                    aria-label={`${s.muted ? 'Unmute' : 'Mute'} ${name}`}
                    aria-pressed={s.muted}
                    onClick={() => toggleSessionMute(s)}
                  >
                    {s.muted ? (
                      <Icon name="mute" size={14} />
                    ) : s.icon_data_url ? (
                      <img src={s.icon_data_url} alt="" />
                    ) : (
                      name[0].toUpperCase()
                    )}
                  </button>
                  <Slider
                    variant="vertical"
                    label={`${name} volume`}
                    value={clamp(s.volume / 100, 0, 1)}
                    onChange={(v) => setSessionVolume(s, v)}
                  />
                  <output>{Math.round(s.volume)}%</output>
                  <span>{name}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="m-bar">
        <span className="t" ref={seek.curRef}>
          0:00
        </span>
        <Slider
          label="Seek"
          variant="thin"
          sliderRef={seek.sliderRef}
          onChange={seek.onChange}
          onCommit={seek.onCommit}
          onDragEnd={seek.onDragEnd}
          onNudge={seek.onNudge}
        />
        <span className="t">{fmtTime(duration)}</span>
        <div className="ctl">
          <button
            type="button"
            className={`rbtn sm${shuffle ? ' on' : ''}`}
            aria-label="Shuffle"
            aria-pressed={shuffle}
            onClick={toggleShuffle}
          >
            <Icon name="shuffle" size={14} />
          </button>
          <button type="button" className="rbtn" aria-label="Previous" onClick={actions.prev}>
            <Icon name="prev" size={15} className="fill" />
          </button>
          <button
            type="button"
            className="pbtn"
            aria-label={data.isMusicPlaying ? 'Pause' : 'Play'}
            onClick={actions.playPause}
          >
            <Icon name={data.isMusicPlaying ? 'pause' : 'play'} size={20} className="fill" />
          </button>
          <button type="button" className="rbtn" aria-label="Next" onClick={actions.next}>
            <Icon name="next" size={15} className="fill" />
          </button>
          <button
            type="button"
            className={`rbtn sm${repeat !== 0 ? ' on' : ''}`}
            aria-label={repeat === 1 ? 'Repeat track' : repeat === 2 ? 'Repeat all' : 'Repeat off'}
            aria-pressed={repeat !== 0}
            onClick={cycleRepeat}
          >
            <Icon name="repeat" size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
