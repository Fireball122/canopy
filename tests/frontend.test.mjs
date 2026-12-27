import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});
after(() => vite.close());

const { sanitizeSettings } = await vite.ssrLoadModule('/src/context/SettingsContext.tsx');
const { parseForecast } = await vite.ssrLoadModule('/src/services/weather.ts');
const { knownDuration } = await vite.ssrLoadModule('/src/hooks/usePlaybackClock.ts');
const { formatProcessCpu } = await vite.ssrLoadModule('/src/services/hostBridge.ts');
const { catchUp, timerAlerts } = await vite.ssrLoadModule(
  '/src/views/styles/bento/timer-phases.ts',
);

const NOW = Date.parse('2026-03-10T09:00:00Z');
const forecast = (overrides = {}) => ({
  utc_offset_seconds: 0,
  current: {
    temperature_2m: 12.4,
    weather_code: 3,
    apparent_temperature: 10.6,
    relative_humidity_2m: 55,
    wind_speed_10m: 8,
  },
  hourly: {
    time: ['2026-03-10T08:00', '2026-03-10T09:00', '2026-03-10T10:00'],
    temperature_2m: [11, 12, null],
    weather_code: [3, 3, 3],
  },
  daily: {
    time: ['2026-03-10', '2026-03-11'],
    temperature_2m_max: [15, null],
    temperature_2m_min: [5, 6],
    weather_code: [3, 0],
  },
  ...overrides,
});
const parse = (data) => parseForecast(data, 'Oslo', 'celsius', NOW);

test('settings: wrong types, unknown keys and prototype keys are dropped', () => {
  const clean = sanitizeSettings(
    JSON.parse(
      '{"pinnedApps":null,"appWidth":99999,"nope":1,"__proto__":{"x":1},"uiStyle":"bento"}',
    ),
  );
  assert.deepEqual(clean, { uiStyle: 'bento' });
  assert.deepEqual(sanitizeSettings([]), {});
});

test('settings: a mascot saved under the old address moves to the new one', () => {
  assert.equal(
    sanitizeSettings({ customMascotGifUrl: 'https://canopy.local/mascot/a.gif' })
      .customMascotGifUrl,
    'https://canopy-media.local/mascot/a.gif',
  );
});

test('weather: missing hours and days are dropped, not guessed', () => {
  const w = parse(forecast());
  assert.equal(w.isLive, true);
  assert.equal(w.temp, 12);
  assert.deepEqual(
    w.hourly.map((h) => h.temp),
    [12],
  );
  assert.deepEqual(
    w.daily.map((d) => [d.tempMax, d.tempMin]),
    [[15, 5]],
  );
  assert.equal(w.uvIndex, undefined);
});

test('weather: an incomplete current reading is unavailable', () => {
  const { current } = forecast();
  for (const key of Object.keys(current)) {
    assert.equal(parse(forecast({ current: { ...current, [key]: null } })).isLive, false, key);
  }
  assert.equal(parse({}).isLive, false);
});

test('playback: a missing or placeholder length is unknown', () => {
  assert.deepEqual(
    [undefined, null, Number.NaN, 0, 1, 200].map(knownDuration),
    [0, 0, 0, 0, 0, 200],
  );
});

test('processes: unreadable CPU use is not shown as zero', () => {
  assert.deepEqual([null, 0, 3.14].map(formatProcessCpu), ['–', '0.0%', '3.1%']);
});

test('focus timer: catches up on phases that ended while the panel was closed', () => {
  const started = { left: 1500, total: 1500, run: true, mode: 'focus', sess: 0, endsAt: NOW };
  const at = (seconds) => catchUp(started, NOW + seconds * 1000);

  assert.equal(at(-60).left, 60);
  assert.deepEqual([at(0).mode, at(0).left, at(0).sess], ['break', 300, 1]);
  assert.deepEqual([at(100).mode, at(100).left], ['break', 200]);
  assert.deepEqual([at(310).mode, at(310).left, at(310).run], ['focus', 1490, true]);
  assert.equal(at(24 * 3600).run, false, 'an unattended timer stops');

  const alerts = timerAlerts(started);
  assert.deepEqual(
    alerts.slice(0, 2).map((a) => (a.at - NOW) / 1000),
    [0, 300],
  );
  assert.equal(alerts.length, 8);
  assert.deepEqual(timerAlerts({ ...started, run: false }), []);
});

const { regionDefaults, windUnitFor } = await vite.ssrLoadModule('/src/services/regionDefaults.ts');

test('first-run defaults follow the Windows region', () => {
  assert.deepEqual(regionDefaults('en-US'), {
    clockFormat: '12h',
    calendarFirstDay: 'sunday',
    temperatureUnit: 'fahrenheit',
  });
  assert.deepEqual(regionDefaults('de-DE'), {
    clockFormat: '24h',
    calendarFirstDay: 'monday',
    temperatureUnit: 'celsius',
  });
  assert.equal(windUnitFor('celsius', 'de-DE'), 'km/h');
  assert.equal(windUnitFor('celsius', 'en-GB'), 'mph');
});
