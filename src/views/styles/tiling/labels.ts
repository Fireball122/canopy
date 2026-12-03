import type { MediaInfo, SystemStats, WallpaperEntry } from '../../../services/hostBridge';
import type { WsDef } from './layout';
import type { LyricsStatus } from './useLyrics';
import { pad } from './util';
import type { PaneLabel } from './Workspace';

interface LabelEnv {
  currentTime: Date;
  media: MediaInfo;
  stats: SystemStats;
  wallpapers: WallpaperEntry[];
  appcat: string;
  lyricsStatus: LyricsStatus;
}

/** Tile titles / right-hand meta text, filled with live values where the concept had static text. */
export function paneLabels(def: WsDef, env: LabelEnv): Record<string, PaneLabel> {
  const out: Record<string, PaneLabel> = {};
  for (const p of def.panes) out[p.id] = { title: p.title, meta: p.meta };
  const set = (id: string, patch: Partial<PaneLabel>) => {
    if (out[id]) out[id] = { ...out[id], ...patch };
  };
  const d = env.currentTime;
  switch (def.key) {
    case 'dash':
      set('clock', { meta: `${pad(d.getHours())}:${pad(d.getMinutes())}` });
      set('cal', { meta: d.toLocaleString('en', { month: 'short' }).toLowerCase() });
      set('media', {
        meta: (env.media.source_app ?? 'player').replace(/\.exe$/i, '').toLowerCase(),
      });
      break;
    case 'media':
      set('lyrics', {
        meta:
          env.lyricsStatus === 'ready'
            ? 'synced'
            : env.lyricsStatus === 'plain'
              ? 'unsynced'
              : env.lyricsStatus === 'loading'
                ? 'searching'
                : 'lrclib',
      });
      break;
    case 'perf':
      set('cpu', { meta: (env.stats.cpu_name ?? '').slice(0, 24) });
      set('mem', { meta: `${Math.round(env.stats.ram_total_gb)} GiB` });
      set('gpu', { meta: (env.stats.gpu_name ?? '').slice(0, 24) });
      set('net', { meta: 'live' });
      break;
    case 'apps':
      set('list', { title: env.appcat === 'all' ? 'all apps' : env.appcat });
      break;
    case 'wall':
      set('grid', { meta: `${env.wallpapers.length} images` });
      break;
    default:
      break;
  }
  return out;
}
