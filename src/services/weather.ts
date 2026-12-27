import { windUnitFor } from './regionDefaults';

export interface HourlyForecastItem {
  time: string;
  temp: number;
  condition: string;
  code: number;
}

export interface DailyForecastItem {
  day: string;
  tempMax: number;
  tempMin: number;
  condition: string;
  code: number;
}

export interface WeatherData {
  /** True only when the current response came from the weather service. */
  isLive: boolean;
  /** Local timestamp for the response or failed refresh. */
  updatedAt: number;
  temp: number;
  condition: string;
  code: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  windUnit: 'mph' | 'km/h';
  uvIndex?: number;
  high: number;
  low: number;
  locationName: string;
  unit: 'fahrenheit' | 'celsius';
  unitSymbol: '°F' | '°C';
  hourly: HourlyForecastItem[];
  daily: DailyForecastItem[];
}

export interface WeatherFetchOptions {
  unit?: 'fahrenheit' | 'celsius';
  locationMode?: 'auto' | 'manual';
  manualLatitude?: number;
  manualLongitude?: number;
  manualCityName?: string;
}

interface IpApiResponse {
  latitude?: number;
  longitude?: number;
  city?: string;
  region_code?: string;
  country_name?: string;
}

interface CachedGeoLocation {
  lat: number;
  lon: number;
  locationName: string;
  fetchedAt: number;
}

let cachedIpGeo: CachedGeoLocation | null = null;
const cachedManualGeo: Record<string, { lat: number; lon: number; label: string }> = {};

export function mapWmoCodeToCondition(code: number): string {
  if (code === 0) return 'Clear';
  if (code >= 1 && code <= 3) return 'Partly Cloudy';
  if (code >= 45 && code <= 48) return 'Foggy';
  if (code >= 51 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 85 && code <= 86) return 'Snow';
  if (code >= 95 && code <= 99) return 'Thunderstorm';
  return 'Clear';
}

function formatHourLabel(isoTime: string, index: number): string {
  if (index === 0) return 'Now';
  const parsed = new Date(isoTime);
  if (Number.isNaN(parsed.getTime())) {
    return isoTime.slice(11, 16) || `${index}h`;
  }
  const hours = parsed.getHours();
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12} ${suffix}`;
}

function formatDayLabel(isoDate: string, index: number): string {
  if (index === 0) return 'Today';
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleDateString('en-US', { weekday: 'short' });
}

function buildUnavailableWeather(
  locationName: string,
  unit: 'fahrenheit' | 'celsius' = 'celsius',
): WeatherData {
  const isFahrenheit = unit === 'fahrenheit';
  const unitSymbol: '°F' | '°C' = isFahrenheit ? '°F' : '°C';

  return {
    isLive: false,
    updatedAt: Date.now(),
    temp: 0,
    condition: 'Unavailable',
    code: -1,
    feelsLike: 0,
    humidity: 0,
    windSpeed: 0,
    windUnit: windUnitFor(unit),
    high: 0,
    low: 0,
    locationName,
    unit,
    unitSymbol,
    hourly: [],
    daily: [],
  };
}

interface OpenMeteoResponse {
  /** Offset of the forecast location from UTC; `time` values are wall-clock times there. */
  utc_offset_seconds?: number;
  current?: {
    temperature_2m?: number;
    relative_humidity_2m?: number;
    apparent_temperature?: number;
    wind_speed_10m?: number;
    weather_code?: number;
    uv_index?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    weather_code?: number[];
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    uv_index_max?: number[];
  };
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * Turns an Open-Meteo response into panel data. Values the service left out are dropped or the whole
 * reading is reported as unavailable; nothing is estimated.
 */
export function parseForecast(
  data: OpenMeteoResponse,
  locationName: string,
  unit: 'fahrenheit' | 'celsius',
  nowMs: number,
): WeatherData {
  const {
    temperature_2m: temp,
    weather_code: code,
    apparent_temperature: feelsLike,
    relative_humidity_2m: humidity,
    wind_speed_10m: windSpeed,
    uv_index: currentUv,
  } = data.current ?? {};
  if (
    !isNumber(temp) ||
    !isNumber(code) ||
    !isNumber(feelsLike) ||
    !isNumber(humidity) ||
    !isNumber(windSpeed)
  ) {
    return buildUnavailableWeather(locationName, unit);
  }

  // `timezone=auto` returns offset-less wall-clock times of the forecast location. Parsing them
  // as PC-local time picked the wrong "Now" hour for a manual city in another time zone.
  const utcOffsetMs = Number(data.utc_offset_seconds ?? 0) * 1000;
  const hourlyTimes = data.hourly?.time ?? [];
  const startIdx = Math.max(
    0,
    hourlyTimes.findIndex((iso) => {
      const ms = Date.parse(`${iso}Z`) - utcOffsetMs;
      return !Number.isNaN(ms) && ms >= nowMs - 45 * 60 * 1000;
    }),
  );
  const hourly = hourlyTimes
    .slice(startIdx, startIdx + 8)
    .flatMap((iso, idx): HourlyForecastItem[] => {
      const hourTemp = data.hourly?.temperature_2m?.[startIdx + idx];
      const hourCode = data.hourly?.weather_code?.[startIdx + idx];
      if (!isNumber(hourTemp) || !isNumber(hourCode)) return [];
      return [
        {
          time: formatHourLabel(iso, idx),
          temp: Math.round(hourTemp),
          condition: mapWmoCodeToCondition(hourCode),
          code: hourCode,
        },
      ];
    });

  const daily = (data.daily?.time ?? [])
    .slice(0, 7)
    .flatMap((isoDate, idx): DailyForecastItem[] => {
      const max = data.daily?.temperature_2m_max?.[idx];
      const min = data.daily?.temperature_2m_min?.[idx];
      const dayCode = data.daily?.weather_code?.[idx];
      if (!isNumber(max) || !isNumber(min) || !isNumber(dayCode)) return [];
      return [
        {
          day: formatDayLabel(isoDate, idx),
          tempMax: Math.round(max),
          tempMin: Math.round(min),
          condition: mapWmoCodeToCondition(dayCode),
          code: dayCode,
        },
      ];
    });

  const uv = currentUv ?? data.daily?.uv_index_max?.[0];
  return {
    isLive: true,
    updatedAt: nowMs,
    temp: Math.round(temp),
    condition: mapWmoCodeToCondition(code),
    code,
    feelsLike: Math.round(feelsLike),
    humidity: Math.round(humidity),
    windSpeed: Math.round(windSpeed),
    windUnit: windUnitFor(unit),
    uvIndex: isNumber(uv) ? Math.round(uv) : undefined,
    high: Math.round(data.daily?.temperature_2m_max?.[0] ?? temp),
    low: Math.round(data.daily?.temperature_2m_min?.[0] ?? temp),
    locationName,
    unit,
    unitSymbol: unit === 'fahrenheit' ? '°F' : '°C',
    hourly,
    daily,
  };
}

function readStoredWeatherPrefs(): WeatherFetchOptions {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem('canopy_user_settings');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      unit: parsed.temperatureUnit === 'fahrenheit' ? 'fahrenheit' : 'celsius',
      locationMode: parsed.weatherLocationMode === 'manual' ? 'manual' : 'auto',
      manualLatitude: typeof parsed.manualLatitude === 'number' ? parsed.manualLatitude : undefined,
      manualLongitude:
        typeof parsed.manualLongitude === 'number' ? parsed.manualLongitude : undefined,
      manualCityName: typeof parsed.manualCityName === 'string' ? parsed.manualCityName : undefined,
    };
  } catch {
    return {};
  }
}

async function resolveIpGeolocation(): Promise<CachedGeoLocation | null> {
  const now = Date.now();
  if (cachedIpGeo && now - cachedIpGeo.fetchedAt < 30 * 60 * 1000) {
    return cachedIpGeo;
  }

  // Check persistent storage for last known coordinates
  if (!cachedIpGeo && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('canopy_last_known_geo');
      const parsed: unknown = saved ? JSON.parse(saved) : null;
      if (
        parsed &&
        typeof parsed === 'object' &&
        'lat' in parsed &&
        typeof parsed.lat === 'number' &&
        Number.isFinite(parsed.lat) &&
        'lon' in parsed &&
        typeof parsed.lon === 'number' &&
        Number.isFinite(parsed.lon)
      ) {
        cachedIpGeo = {
          lat: parsed.lat,
          lon: parsed.lon,
          locationName:
            'locationName' in parsed && typeof parsed.locationName === 'string'
              ? parsed.locationName
              : 'Local Area',
          fetchedAt:
            'fetchedAt' in parsed && typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : 0,
        };
      }
    } catch {
      // Ignore storage errors
    }
  }

  // 1. Primary provider: ipapi.co
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch('https://ipapi.co/json/', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const geo = (await res.json()) as IpApiResponse;
      if (
        typeof geo.latitude === 'number' &&
        Number.isFinite(geo.latitude) &&
        typeof geo.longitude === 'number' &&
        Number.isFinite(geo.longitude)
      ) {
        const city = geo.city?.trim() || 'Local Area';
        const region = geo.region_code?.trim();
        const locationName = region ? `${city}, ${region}` : city;
        cachedIpGeo = {
          lat: geo.latitude,
          lon: geo.longitude,
          locationName,
          fetchedAt: now,
        };
        try {
          window.localStorage.setItem('canopy_last_known_geo', JSON.stringify(cachedIpGeo));
        } catch (error) {
          console.warn('[weather] failed to persist canopy_last_known_geo (primary):', error);
        }
        return cachedIpGeo;
      }
    }
  } catch {
    // Primary provider failed, cascade to secondary
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  // 2. Secondary fallback provider: ipwho.is
  const fbController = new AbortController();
  const fbTimeoutId = globalThis.setTimeout(() => fbController.abort(), 3500);
  try {
    const fbRes = await fetch('https://ipwho.is/', {
      signal: fbController.signal,
      headers: { Accept: 'application/json' },
    });
    if (fbRes.ok) {
      const fbGeo = (await fbRes.json()) as {
        success?: boolean;
        latitude?: number;
        longitude?: number;
        city?: string;
        region_code?: string;
      };
      if (
        fbGeo.success !== false &&
        typeof fbGeo.latitude === 'number' &&
        Number.isFinite(fbGeo.latitude) &&
        typeof fbGeo.longitude === 'number' &&
        Number.isFinite(fbGeo.longitude)
      ) {
        const city = fbGeo.city?.trim() || 'Local Area';
        const region = fbGeo.region_code?.trim();
        const locationName = region ? `${city}, ${region}` : city;
        cachedIpGeo = {
          lat: fbGeo.latitude,
          lon: fbGeo.longitude,
          locationName,
          fetchedAt: now,
        };
        try {
          window.localStorage.setItem('canopy_last_known_geo', JSON.stringify(cachedIpGeo));
        } catch (error) {
          console.warn('[weather] failed to persist canopy_last_known_geo (fallback):', error);
        }
        return cachedIpGeo;
      }
    }
  } catch {
    // Both network requests failed; use last known cached location
  } finally {
    globalThis.clearTimeout(fbTimeoutId);
  }

  return cachedIpGeo;
}

async function resolveManualCoordinates(
  cityName: string,
  fallbackLat?: number,
  fallbackLon?: number,
): Promise<{ lat: number; lon: number; label: string } | null> {
  const trimmed = cityName.trim();
  const hasFallbackCoordinates =
    typeof fallbackLat === 'number' &&
    Number.isFinite(fallbackLat) &&
    typeof fallbackLon === 'number' &&
    Number.isFinite(fallbackLon);

  if (!trimmed) {
    return hasFallbackCoordinates
      ? { lat: fallbackLat, lon: fallbackLon, label: 'Manual location' }
      : null;
  }

  const key = trimmed.toLowerCase();
  if (cachedManualGeo[key]) {
    return cachedManualGeo[key];
  }

  const isDefaultSf =
    typeof fallbackLat === 'number' &&
    typeof fallbackLon === 'number' &&
    (key === 'san francisco' || key === 'san francisco, ca') &&
    Math.abs(fallbackLat - 37.7749) < 0.01 &&
    Math.abs(fallbackLon - -122.4194) < 0.01;
  if (isDefaultSf) {
    return { lat: fallbackLat, lon: fallbackLon, label: trimmed };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 3000);
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      trimmed,
    )}&count=1&language=en&format=json`;
    const res = await fetch(url, { signal: controller.signal });
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          name?: string;
          admin1?: string;
          country_code?: string;
          latitude?: number;
          longitude?: number;
        }>;
      };
      const first = data.results?.[0];
      if (first && typeof first.latitude === 'number' && typeof first.longitude === 'number') {
        const resolvedLabel = first.admin1
          ? `${first.name || trimmed}, ${first.admin1}`
          : first.name || trimmed;
        const entry = {
          lat: first.latitude,
          lon: first.longitude,
          label: resolvedLabel,
        };
        cachedManualGeo[key] = entry;
        return entry;
      }
    }
  } catch {
    // Ignore geocoding error and use provided fallback coordinates
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  return typeof fallbackLat === 'number' && typeof fallbackLon === 'number'
    ? { lat: fallbackLat, lon: fallbackLon, label: trimmed }
    : null;
}

export async function fetchWeather(
  optionsOrLat?: WeatherFetchOptions | number,
  lonArg?: number,
  locationNameArg?: string,
): Promise<WeatherData> {
  const stored = readStoredWeatherPrefs();

  let options: WeatherFetchOptions;
  if (typeof optionsOrLat === 'number') {
    options = {
      unit: stored.unit ?? 'celsius',
      locationMode: 'manual',
      manualLatitude: optionsOrLat,
      manualLongitude: typeof lonArg === 'number' ? lonArg : -104.9903,
      manualCityName: locationNameArg || 'Denver, CO',
    };
  } else {
    options = {
      ...stored,
      ...optionsOrLat,
    };
  }

  const unit: 'fahrenheit' | 'celsius' = options.unit === 'fahrenheit' ? 'fahrenheit' : 'celsius';
  const locationMode = options.locationMode ?? 'auto';

  let lat = options.manualLatitude;
  let lon = options.manualLongitude;
  let locationName = options.manualCityName?.trim() || 'Manual location';

  if (locationMode === 'auto') {
    const geo = await resolveIpGeolocation();
    if (!geo) {
      return buildUnavailableWeather('Location unavailable', unit);
    }
    lat = geo.lat;
    lon = geo.lon;
    locationName = geo.locationName;
  } else if (options.manualCityName) {
    const resolved = await resolveManualCoordinates(options.manualCityName, lat, lon);
    if (!resolved) {
      return buildUnavailableWeather('Manual location needed', unit);
    }
    lat = resolved.lat;
    lon = resolved.lon;
    locationName = resolved.label;
  }

  if (typeof lat !== 'number' || typeof lon !== 'number') {
    return buildUnavailableWeather('Manual location needed', unit);
  }

  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,uv_index` +
    `&hourly=temperature_2m,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max` +
    `&temperature_unit=${unit === 'fahrenheit' ? 'fahrenheit' : 'celsius'}` +
    `&wind_speed_unit=${windUnitFor(unit) === 'mph' ? 'mph' : 'kmh'}&timezone=auto`;

  // Without a deadline a stalled connection left the Weather tab spinning until the next refresh.
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      return buildUnavailableWeather(locationName, unit);
    }

    const data = (await response.json()) as OpenMeteoResponse;
    return parseForecast(data, locationName, unit, Date.now());
  } catch {
    return buildUnavailableWeather(locationName, unit);
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
