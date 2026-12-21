import type React from 'react';
import {
  type MutableRefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getSpectrum, subscribeSpectrum } from '../../services/spectrum';
import './island/island.css';
import type { IslandActions, IslandData, LiveData } from './island/context';
import { IslandCore } from './island/IslandCore';
import type { StyleShellProps } from './types';

/**
 * Dynamic-Island style shell.
 *
 * This wrapper only adapts the host props: the 25 Hz spectrum feed and the 10 Hz playhead go into
 * a ref read by rAF loops (so the tree does not re-render for them), and every callback is exposed
 * through a stable `actions` object so the memoised core re-renders only for real data changes.
 */
export const IslandShell: React.FC<StyleShellProps> = (props) => {
  const latest = useRef(props);
  const [live] = useState<MutableRefObject<LiveData>>(() => ({
    current: {
      bands: getSpectrum(),
      pos: props.effectivePosition,
      at: performance.now(),
      playing: props.isMusicPlaying,
    },
  }));

  useLayoutEffect(() => {
    latest.current = props;
  });

  useEffect(
    () =>
      subscribeSpectrum(() => {
        live.current.bands = getSpectrum();
      }),
    [live],
  );

  const { isMusicPlaying, effectivePosition } = props;
  useLayoutEffect(() => {
    const feed = live.current;
    feed.playing = isMusicPlaying;
    if (feed.pos !== effectivePosition) {
      feed.pos = effectivePosition;
      feed.at = performance.now();
    }
  }, [live, isMusicPlaying, effectivePosition]);

  const actions = useMemo<IslandActions>(
    () => ({
      playPause: () => latest.current.onPlayPause(),
      prev: () => latest.current.onPrev(),
      next: () => latest.current.onNext(),
      seek: (secs) => latest.current.onSeek(secs),
      selectSession: (id) => latest.current.onSelectSession(id),
      setVolume: (v) => latest.current.onVolumeChange(v),
      setMicLevel: (v) => latest.current.onMicLevelChange(v),
      toggleMicMute: () => latest.current.onMicMuteToggle(),
      setCaffeine: (on) => latest.current.setCaffeineActive(on),
      setDnd: (on) => latest.current.setDndActive(on),
      setBrightness: (v) => latest.current.onBrightnessChange(v),
      refreshWeather: () => latest.current.onRefreshWeather(),
    }),
    [],
  );

  const {
    stats,
    media,
    resolvedArtwork,
    effectiveDuration,
    volume,
    micVolume,
    micMuted,
    brightness,
    caffeineActive,
    dndActive,
    battery,
    weather,
    currentTime,
    installedApps,
    weatherLoading,
  } = props;
  const data = useMemo<IslandData>(
    () => ({
      stats,
      media,
      resolvedArtwork,
      isMusicPlaying,
      effectiveDuration,
      volume,
      micVolume,
      micMuted,
      brightness,
      caffeineActive,
      dndActive,
      battery,
      weather,
      currentTime,
      installedApps,
      weatherLoading,
    }),
    [
      stats,
      media,
      resolvedArtwork,
      isMusicPlaying,
      effectiveDuration,
      volume,
      micVolume,
      micMuted,
      brightness,
      caffeineActive,
      dndActive,
      battery,
      weather,
      currentTime,
      weatherLoading,
      installedApps,
    ],
  );

  return <IslandCore data={data} actions={actions} live={live} />;
};
