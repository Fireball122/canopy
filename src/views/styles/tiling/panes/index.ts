import type React from 'react';
import { AppListPane, SearchPane, SessionPane } from './Apps';
import { BluetoothPane, HotspotPane, InterfacePane, WifiPane } from './Connect';
import {
  CalendarPane,
  CapiPane,
  ClockPane,
  DockPane,
  MiniMediaPane,
  VolumePane,
  WeatherMiniPane,
} from './Dashboard';
import { LyricsPane, MixerPane, NowPlayingPane, SpectrumPane } from './Media';
import { CpuPane, DiskPane, FpsPane, GpuPane, MemPane, NetPane, ProcsPane } from './Perf';
import { PowerActionsPane, PowerPlanPane, PowerSessionPane } from './Power';
import { SettingsHostPane, SidePane } from './Settings';
import { TerminalPane } from './Terminal';
import { WallBarPane, WallGridPane, WallPalettePane, WallPreviewPane } from './Wallpaper';
import { WxDetailsPane, WxForecastPane, WxHourlyPane, WxNowPane } from './Weather';

/** Tile bodies keyed by `<workspace key>:<pane id>` (see layout.ts). */
export const PANE_BODIES: Record<string, React.FC> = {
  'perf:fps': FpsPane,
  'wall:bar': WallBarPane,
  'conn:hs': HotspotPane,
  'term:sh': TerminalPane,
  'dash:clock': ClockPane,
  'dash:weather': WeatherMiniPane,
  'dash:cal': CalendarPane,
  'dash:media': MiniMediaPane,
  'dash:capi': CapiPane,
  'dash:dock': DockPane,
  'dash:vol': VolumePane,
  'media:np': NowPlayingPane,
  'media:vis': SpectrumPane,
  'media:lyrics': LyricsPane,
  'media:mixer': MixerPane,
  'perf:cpu': CpuPane,
  'perf:mem': MemPane,
  'perf:gpu': GpuPane,
  'perf:procs': ProcsPane,
  'perf:net': NetPane,
  'perf:disk': DiskPane,
  'apps:search': SearchPane,
  'apps:list': AppListPane,
  'apps:side': SessionPane,
  'wall:grid': WallGridPane,
  'wall:preview': WallPreviewPane,
  'wall:pal': WallPalettePane,
  'wx:now': WxNowPane,
  'wx:fc': WxForecastPane,
  'wx:hr': WxHourlyPane,
  'wx:det': WxDetailsPane,
  'conn:wifi': WifiPane,
  'conn:bt': BluetoothPane,
  'conn:info': InterfacePane,
  'pwr:act': PowerActionsPane,
  'pwr:sess': PowerSessionPane,
  'pwr:plan': PowerPlanPane,
  'set:gen': SettingsHostPane,
  'set:side': SidePane,
};
