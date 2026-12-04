import type {
  BatteryStatus,
  InstalledAppItem,
  MediaInfo,
  SystemStats,
} from '../../services/hostBridge';
import type { WeatherData } from '../../services/weather';

export interface StyleShellProps {
  stats: SystemStats;
  media: MediaInfo;
  resolvedArtwork: string | null;
  isMusicPlaying: boolean;
  spectrumBands: number[];
  effectivePosition: number;
  effectiveDuration: number;
  volume: number;
  onVolumeChange: (val: number) => void;
  micVolume: number;
  onMicLevelChange: (val: number) => void;
  micMuted: boolean;
  onMicMuteToggle: () => void;
  brightness: number;
  onBrightnessChange: (val: number) => void;
  caffeineActive: boolean;
  setCaffeineActive: (val: boolean) => void;
  dndActive: boolean;
  setDndActive: (val: boolean) => void;
  battery: BatteryStatus | null;
  weather: WeatherData;
  currentTime: Date;
  installedApps: InstalledAppItem[];
  onPlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (posSecs: number) => void;
  onSelectSession: (id: string) => void;
  onNavigateTab: (tab: string) => void;
  onToastNotification: (msg: string) => void;
  onRefreshWeather: () => void;
  weatherLoading: boolean;
}
