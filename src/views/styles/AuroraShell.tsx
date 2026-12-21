import type React from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getSpectrum, subscribeSpectrum } from '../../services/spectrum';
import { AuroraRoot } from './aurora/AuroraRoot';
import { AuroraEngine } from './aurora/engine';
import { createValueStore } from './aurora/runtime';
import type { AuroraHandlers } from './aurora/shared';
import type { StyleShellProps } from './types';

/**
 * Aurora — album-art aurora glass.
 *
 * The app re-renders the shell at every playhead tick, so this wrapper only hands the slow-moving
 * data to the memoised root. The spectrum store feeds the animation engine directly and the playhead
 * goes to a tiny store that only the scrubber/lyrics subscribe to.
 */
export const AuroraShell: React.FC<StyleShellProps> = (props) => {
  const engine = useMemo(() => new AuroraEngine(), []);
  // One store that outlives renders; only the scrubber/lyrics/progress components subscribe to it.
  const [store] = useState(() => createValueStore(props.effectivePosition));
  useEffect(() => {
    store.set(props.effectivePosition);
  }, [store, props.effectivePosition]);

  useEffect(() => {
    const push = () => engine.setBands(getSpectrum());
    push();
    return subscribeSpectrum(push);
  }, [engine]);

  // Handlers from the app are recreated on every render; expose stable wrappers that always call
  // the latest one so the memoised root never re-renders because of them.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const handlers = useMemo<AuroraHandlers>(
    () => ({
      onVolumeChange: (v) => latest.current.onVolumeChange(v),
      onMicLevelChange: (v) => latest.current.onMicLevelChange(v),
      onMicMuteToggle: () => latest.current.onMicMuteToggle(),
      onBrightnessChange: (v) => latest.current.onBrightnessChange(v),
      setCaffeineActive: (v) => latest.current.setCaffeineActive(v),
      setDndActive: (v) => latest.current.setDndActive(v),
      onPlayPause: () => latest.current.onPlayPause(),
      onPrev: () => latest.current.onPrev(),
      onNext: () => latest.current.onNext(),
      onSeek: (s) => latest.current.onSeek(s),
      onSelectSession: (id) => latest.current.onSelectSession(id),
    }),
    [],
  );

  return (
    <AuroraRoot
      engine={engine}
      handlers={handlers}
      position={store}
      stats={props.stats}
      media={props.media}
      artwork={props.resolvedArtwork}
      playing={props.isMusicPlaying}
      duration={props.effectiveDuration}
      volume={props.volume}
      micVolume={props.micVolume}
      micMuted={props.micMuted}
      brightness={props.brightness}
      caffeineActive={props.caffeineActive}
      dndActive={props.dndActive}
      battery={props.battery}
      weather={props.weather}
      now={props.currentTime}
      apps={props.installedApps}
      onRefreshWeather={props.onRefreshWeather}
      weatherLoading={props.weatherLoading}
    />
  );
};
