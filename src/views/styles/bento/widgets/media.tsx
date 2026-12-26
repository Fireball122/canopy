import { useState } from 'react';
import { Icon } from '../icons';
import { type MediaState, useMediaState, useSwapText } from '../media-state';
import type { CssVars } from '../types';
import { Slider, Viz } from '../ui';
import { formatClock } from '../viz';

/** Shuffle / prev / play / next / repeat — shared by the widget and the Media tab. */
export function MediaControls({ media }: { media: MediaState }) {
  return (
    <>
      <button
        type="button"
        className={`rb v-L ${media.shuffle ? 'on' : 'dim'}`}
        aria-label="Shuffle"
        aria-pressed={media.shuffle}
        onClick={media.toggleShuffle}
      >
        <Icon name="shuffle" />
      </button>
      <button type="button" className="rb" aria-label="Previous track" onClick={media.prev}>
        <Icon name="prev" />
      </button>
      <button
        type="button"
        className="rb pl"
        aria-label={media.playing ? 'Pause' : 'Play'}
        onClick={media.play}
      >
        <Icon name={media.playing ? 'pause' : 'play'} />
      </button>
      <button type="button" className="rb" aria-label="Next track" onClick={media.next}>
        <Icon name="next" />
      </button>
      <button
        type="button"
        className={`rb v-L ${media.repeat ? 'on' : 'dim'}`}
        aria-label="Repeat"
        aria-pressed={media.repeat}
        onClick={media.toggleRepeat}
      >
        <Icon name="repeat" />
      </button>
    </>
  );
}

/** Elapsed / scrubber / total. */
export function SeekRow({ media }: { media: MediaState }) {
  const [scrub, setScrub] = useState<number | null>(null);
  const { duration } = media;
  const shown = scrub === null || duration === 0 ? media.position : scrub * duration;
  return (
    <>
      <span>{formatClock(shown)}</span>
      <Slider
        instant
        label="Seek"
        value={duration > 0 ? (scrub ?? media.position / duration) : 0}
        onChange={setScrub}
        onCommit={(v) => {
          media.seek(v * duration);
          setScrub(null);
        }}
      />
      <span>{duration > 0 ? formatClock(duration) : '–:––'}</span>
    </>
  );
}

export function MediaWidget() {
  const media = useMediaState();
  const line = media.lyrics[media.lyricIndex]?.text ?? '';
  const swap = useSwapText(line || '♪');
  const prevLine = media.lyrics[media.lyricIndex - 1]?.text ?? '';
  const nextLine = media.lyrics[media.lyricIndex + 1]?.text ?? '';
  const progress: CssVars = {
    '--v': (media.duration > 0 ? Math.min(1, media.position / media.duration) : 0).toFixed(4),
  };

  return (
    <div className="md">
      <div className="md-art">
        <div className={media.hasArtwork ? 'cover v-SM' : 'cover empty v-SM'}>
          {media.hasArtwork ? null : <Icon name="music" />}
        </div>
        <div className="disc v-L" />
        <Viz kind="ring" className="viz-ring v-L" />
      </div>
      <div className="md-main">
        <div className="md-meta">
          <div className="md-title">{media.title}</div>
          <div className="md-artist">
            {media.artist}
            {media.album ? <span className="v-ML"> · {media.album}</span> : null}
          </div>
        </div>
        <div className={swap.swapping ? 'md-lyr v-M sw' : 'md-lyr v-M'}>{swap.text}</div>
        <div className="md-lines v-L">
          <span>{prevLine}</span>
          <span className="cur">{line || '♪'}</span>
          <span>{nextLine}</span>
        </div>
        <div className="md-seek v-ML">
          <SeekRow media={media} />
        </div>
        <div className="md-ctl">
          <MediaControls media={media} />
        </div>
      </div>
      <Viz kind="bars" count={48} gap={3} className="md-bars v-ML" />
      <div className="md-prog v-S" style={progress}>
        <i />
      </div>
    </div>
  );
}
