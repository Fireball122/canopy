// Single dynamic-import entry: bundles every classic-style view into one lazy chunk, so the
// shell styles never download them (and the main bundle stays small).
export { AppsView } from './views/AppsView';
export { DashboardView } from './views/DashboardView';
export { MediaView } from './views/MediaView';
export { NetworkView } from './views/NetworkView';
export { PerformanceView } from './views/PerformanceView';
export { PowerView } from './views/PowerView';
export { SettingsView } from './views/SettingsView';
export { TerminalView } from './views/TerminalView';
export { WallpaperView } from './views/WallpaperView';
export { WeatherView } from './views/WeatherView';
