import { useState } from 'react';
import { useSettings } from '../../../context/SettingsContext';
import { useIsland } from './context';
import { Icon } from './icons';
import { warn } from './model';
import { errText, reportOk } from './notices';
import { Seg } from './Seg';
import { Sheet } from './Sheet';

interface Place {
  key: string;
  label: string;
  lat: number;
  lon: number;
}

const MODES = [
  { value: 'auto', label: 'Automatic' },
  { value: 'manual', label: 'Manual' },
] as const;

interface GeoResult {
  id?: number;
  name?: string;
  admin1?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
}

/** City lookup through the same Open-Meteo geocoder the weather service resolves names with. */
async function searchPlaces(query: string): Promise<Place[]> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=en&format=json`,
      { signal: controller.signal },
    );
    if (!res.ok) throw new Error(`Geocoder returned HTTP ${res.status}`);
    const body = (await res.json()) as { results?: GeoResult[] };
    return (body.results ?? []).flatMap((r) =>
      typeof r.latitude === 'number' && typeof r.longitude === 'number' && r.name
        ? [
            {
              key: String(r.id ?? `${r.latitude},${r.longitude}`),
              label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
              lat: r.latitude,
              lon: r.longitude,
            },
          ]
        : [],
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The location service did not answer in time');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Weather location: automatic (IP) or a searched city; the app re-fetches when the settings change. */
export const WeatherLocationSheet = ({ onClose }: { onClose: () => void }) => {
  const { settings, updateSettings } = useSettings();
  const { notify } = useIsland();
  const [query, setQuery] = useState(settings.manualCityName ?? '');
  const [results, setResults] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const manual = settings.weatherLocationMode === 'manual';

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    try {
      const found = await searchPlaces(q);
      setResults(found);
      if (found.length === 0) setError(`No places found for “${q}”`);
    } catch (err) {
      warn('location search failed', err);
      setResults(null);
      setError(errText(err));
    } finally {
      setSearching(false);
    }
  };

  const choose = (place: Place) => {
    updateSettings({
      weatherLocationMode: 'manual',
      manualCityName: place.label,
      manualLatitude: place.lat,
      manualLongitude: place.lon,
    });
    reportOk(notify, 'Weather location set', place.label, 'Weather', 'cloudsun');
    onClose();
  };

  return (
    <Sheet title="Weather location" icon="cloudsun" onClose={onClose} width={440}>
      <div className="wl">
        <Seg
          label="Location mode"
          options={MODES}
          value={manual ? 'manual' : 'auto'}
          onChange={(mode) => updateSettings({ weatherLocationMode: mode })}
        />
        {!manual ? (
          <p className="wl-note">
            Canopy locates you from your network. Switch to Manual to pin a city.
          </p>
        ) : (
          <>
            <form
              className="wl-search"
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <input
                className="fld"
                value={query}
                placeholder="Search a city…"
                aria-label="City"
                data-autofocus
                autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="submit" className="tchip pri" disabled={searching || !query.trim()}>
                <Icon
                  name={searching ? 'refresh' : 'search'}
                  size={13}
                  className={searching ? 'spin' : undefined}
                />
                Search
              </button>
            </form>
            {settings.manualCityName && (
              <p className="wl-note">
                Current: <b>{settings.manualCityName}</b>
              </p>
            )}
            {error && (
              <p className="wl-err" role="alert">
                {error}
              </p>
            )}
            {results && results.length > 0 && (
              <ul className="wl-list">
                {results.map((p) => (
                  <li key={p.key}>
                    <button type="button" onClick={() => choose(p)}>
                      <Icon name="radio" size={13} />
                      <span>{p.label}</span>
                      <small>
                        {p.lat.toFixed(1)}°, {p.lon.toFixed(1)}°
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
};
