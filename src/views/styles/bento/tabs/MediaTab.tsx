import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { useMediaState } from '../media-state';
import { glyphForApp } from '../sessions';
import { useBentoTheme } from '../theme';
import type { CssVars } from '../types';
import { Chip, Hd, Viz } from '../ui';
import { MediaControls, SeekRow } from '../widgets/media';

const LINE_HEIGHT = 34;

export function MediaTab() {
  const media = useMediaState();
  const theme = useBentoTheme();
  const sessions = useLive((p) => p.media.sessions);
  const onSelectSession = useLive((p) => p.onSelectSession);
  const lyricsBox = useRef<HTMLDivElement>(null);
  const [boxHeight, setBoxHeight] = useState(0);

  useEffect(() => {
    const box = lyricsBox.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setBoxHeight(box.clientHeight));
    observer.observe(box);
    setBoxHeight(box.clientHeight);
    return () => observer.disconnect();
  }, []);

  const hue: CssVars = { '--h': theme.album.h };
  const hasLyrics = media.lyrics.length > 0;
  const lyricsShift: CssVars = {
    transform: `translateY(${boxHeight / 2 - LINE_HEIGHT / 2 - (hasLyrics ? media.lyricIndex : 0) * LINE_HEIGHT}px)`,
  };
  const source =
    media.source || sessions?.find((s) => s.is_current)?.app_name || media.lyricsLabel || 'Media';
  const queue = (sessions ?? []).slice(0, 3);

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
          label="Synced lyrics"
          sp={
            <Chip ac>
              <Icon name="wifi" />
              {source}
            </Chip>
          }
        />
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
        <Viz kind="bars" count={40} gap={4} className="mv-bars" />
        <div className="q">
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
