import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../../../../context/SettingsContext';
import {
  type InstalledAppItem,
  toggleCaffeine,
  toggleDnd,
  triggerScreenSnip,
} from '../../../../services/hostBridge';
import { useBento } from '../context';
import { Icon, type IconName } from '../icons';
import { useLive } from '../live';
import { useRadios } from '../radios';
import { useToast } from '../toast';
import { Chip, Hd } from '../ui';

/* ---------------------------------------------------------------- quick toggles */

type ToggleKey = 'awake' | 'dnd' | 'snip' | 'saver' | 'wifi' | 'bt';

const TOGGLES: ReadonlyArray<readonly [ToggleKey, IconName, string]> = [
  ['awake', 'coffee', 'Awake'],
  ['dnd', 'belloff', 'DND'],
  ['snip', 'scissors', 'Snip'],
  ['saver', 'bolt', 'Saver'],
  ['wifi', 'wifi', 'Wi-Fi'],
  ['bt', 'bluetooth', 'Bluetooth'],
];

export function TogglesWidget() {
  const toast = useToast();
  const hostname = useLive((p) => p.stats.hostname);
  const caffeine = useLive((p) => p.caffeineActive);
  const setCaffeine = useLive((p) => p.setCaffeineActive);
  const dnd = useLive((p) => p.dndActive);
  const setDnd = useLive((p) => p.setDndActive);
  const radios = useRadios();
  const [snipping, setSnipping] = useState(false);
  const snipTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(snipTimer.current), []);

  const press = useCallback(
    async (key: ToggleKey) => {
      try {
        if (key === 'awake') {
          const res = await toggleCaffeine();
          setCaffeine(res.enabled);
          toast(res.enabled ? 'Keeping PC awake' : 'Awake off', { icon: 'coffee', ms: 1500 });
        } else if (key === 'dnd') {
          const res = await toggleDnd();
          setDnd(res.enabled);
          toast(res.enabled ? 'Do Not Disturb on' : 'Do Not Disturb off', {
            icon: 'belloff',
            ms: 1500,
          });
        } else if (key === 'snip') {
          await triggerScreenSnip();
          setSnipping(true);
          window.clearTimeout(snipTimer.current);
          snipTimer.current = window.setTimeout(() => setSnipping(false), 1500);
          toast('Snip tool armed', { icon: 'scissors', ms: 1500 });
        } else if (key === 'saver') {
          const next = !radios.saver;
          if (await radios.toggleSaver())
            toast(next ? 'Battery saver on' : 'Battery saver off', { icon: 'bolt', ms: 1500 });
        } else if (key === 'wifi') {
          await radios.setWifi(!radios.wifi?.enabled);
        } else {
          await radios.setBt(!radios.bt?.enabled);
        }
      } catch (error) {
        console.warn(`[bento] quick toggle "${key}" failed`, error);
        toast('That toggle is unavailable right now', { icon: 'x' });
      }
    },
    [radios, setCaffeine, setDnd, toast],
  );

  const states: Record<ToggleKey, boolean> = {
    awake: caffeine,
    dnd,
    snip: snipping,
    saver: radios.saver === true,
    wifi: radios.wifi?.enabled === true,
    bt: radios.bt?.enabled === true,
  };

  return (
    <>
      <Hd icon="bolt" label="Quick" sp={<Chip>{hostname}</Chip>} spClass="v-L" />
      <div className="tg">
        {TOGGLES.map(([key, icon, label], i) => (
          <button
            key={key}
            type="button"
            className={['tile', states[key] ? 'on' : '', i > 3 ? 'v-L' : '']
              .filter(Boolean)
              .join(' ')}
            aria-pressed={states[key]}
            onClick={() => void press(key)}
          >
            <Icon name={icon} />
            <span>
              {label}
              <em />
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- quick launch */

interface LaunchItem {
  id: string;
  label: string;
  path: string;
  icon: IconName;
  img?: string | null;
}

const CATALOG: Record<string, { label: string; icon: IconName; path: string }> = {
  terminal: { label: 'Terminal', icon: 'terminal', path: 'wt.exe' },
  explorer: { label: 'Explorer', icon: 'folder', path: 'explorer.exe' },
  taskmgr: { label: 'Task Mgr', icon: 'cpu', path: 'taskmgr.exe' },
  browser: { label: 'Browser', icon: 'compass', path: 'msedge.exe' },
  msedge: { label: 'Browser', icon: 'compass', path: 'msedge.exe' },
  code: { label: 'VS Code', icon: 'code', path: 'code' },
  notepad: { label: 'Notepad', icon: 'file', path: 'notepad.exe' },
  calc: { label: 'Calc', icon: 'calc', path: 'calc.exe' },
  spotify: { label: 'Spotify', icon: 'music', path: 'spotify.exe' },
};

const MAX_LAUNCH = 8;

function resolvePinned(
  ids: readonly string[],
  custom:
    | Record<string, { label: string; path: string; icon_data_url?: string | null }>
    | undefined,
  apps: readonly InstalledAppItem[],
): LaunchItem[] {
  const items: LaunchItem[] = [];
  for (const id of ids) {
    if (!id?.trim()) continue;
    const known = CATALOG[id];
    if (known) {
      items.push({ id, ...known });
      continue;
    }
    const extra = custom?.[id];
    if (extra) {
      items.push({
        id,
        label: extra.label,
        path: extra.path,
        icon: 'apps',
        img: extra.icon_data_url,
      });
      continue;
    }
    const installed = apps.find((a) => a.id === id || a.name === id);
    items.push(
      installed
        ? {
            id,
            label: installed.name,
            path: installed.path || installed.name,
            icon: 'apps',
            img: installed.icon_data_url,
          }
        : { id, label: id, path: id, icon: 'apps' },
    );
  }
  return items.slice(0, MAX_LAUNCH);
}

export function LaunchWidget() {
  const { settings } = useSettings();
  const { launch, go } = useBento();
  const apps = useLive((p) => p.installedApps);
  const items = useMemo(
    () => resolvePinned(settings.pinnedApps ?? [], settings.customApps, apps),
    [settings.pinnedApps, settings.customApps, apps],
  );

  const glyph = (item: LaunchItem) =>
    item.img ? <img src={item.img} alt="" className="lch-img" /> : <Icon name={item.icon} />;

  return (
    <>
      <Hd icon="terminal" label="Quick Launch" className="v-ML" />
      <div className="lc v-S">
        <span className="lc-l">
          <Icon name="terminal" />
        </span>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="lch"
            title={item.label}
            aria-label={`Launch ${item.label}`}
            onClick={() => launch(item.path, item.label)}
          >
            {glyph(item)}
          </button>
        ))}
        <button
          type="button"
          className="lch add"
          title="Pin an app from the Apps tab"
          aria-label="Add app"
          onClick={() => go('apps')}
        >
          <Icon name="plus" />
        </button>
      </div>
      <div className="lc-g v-ML">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="lch"
            title={item.label}
            aria-label={`Launch ${item.label}`}
            onClick={() => launch(item.path, item.label)}
          >
            {glyph(item)}
            <span className="v-L">{item.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
