import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fuzz, snap, fuzzRadiusKm, PRIVATE_FETCH } from '../app/js/privacy.js';
import {
  convertTemp, convertSpeed, convertPressure, fmtTemp, fmtSpeed, fmtPressure, fmtPrecip, fmtDistance, defaultUnits,
} from '../app/js/units.js';
import {
  describeCode, compass, beaufort, uvCategory, usAqiCategory, pressureTrend, moonPhase, nearTermPrecip,
  currentHourIndex, dewPointComfort,
} from '../app/js/wx.js';
import { forecastUrl, inNwsArea } from '../app/js/api.js';

test('fuzzing hides the exact position', () => {
  const exact = { lat: 37.774929, lon: -122.419416 };
  const f = fuzz(exact.lat, exact.lon, 'balanced');
  assert.deepEqual(f, { lat: 37.775, lon: -122.425 });
  // Two points inside the same ~3 km cell map to the same area.
  assert.deepEqual(fuzz(37.7701, -122.4301), fuzz(37.7799, -122.4199));
  assert.deepEqual(fuzz(exact.lat, exact.lon, 'coarse'), { lat: 37.8, lon: -122.4 });
  assert.deepEqual(fuzz(exact.lat, exact.lon, 'fine'), { lat: 37.77, lon: -122.42 });
  assert.equal(snap(0.1 + 0.2, 0.1), 0.3);
  assert.ok(fuzzRadiusKm('balanced') > 1 && fuzzRadiusKm('balanced') < 2);
});

test('outgoing requests carry no cookies or referrer', () => {
  assert.equal(PRIVATE_FETCH.credentials, 'omit');
  assert.equal(PRIVATE_FETCH.referrerPolicy, 'no-referrer');
});

test('forecast URL only contains the fuzzed location', () => {
  const url = new URL(forecastUrl({ lat: 37.775, lon: -122.425 }));
  assert.equal(url.searchParams.get('latitude'), '37.775');
  assert.equal(url.searchParams.get('longitude'), '-122.425');
  assert.equal(url.hostname, 'api.open-meteo.com');
  assert.ok(url.searchParams.get('current').includes('uv_index'));
  assert.ok(url.searchParams.get('current').includes('pressure_msl'));
  assert.equal(url.searchParams.get('models'), null);
  assert.equal(new URL(forecastUrl({ lat: 1, lon: 2 }, 'gfs_seamless')).searchParams.get('models'), 'gfs_seamless');
});

test('unit conversions', () => {
  assert.equal(convertTemp(0, 'F'), 32);
  assert.equal(convertTemp(100, 'F'), 212);
  assert.equal(Math.round(convertSpeed(100, 'mph')), 62);
  assert.equal(convertSpeed(36, 'ms'), 10);
  assert.equal(convertPressure(1013.25, 'inHg').toFixed(2), '29.92');
  assert.equal(fmtTemp(21.6, { temp: 'C' }), '22°');
  assert.equal(fmtTemp(null, { temp: 'C' }), '–');
  assert.equal(fmtSpeed(16.0934, { wind: 'mph' }), '10 mph');
  assert.equal(fmtPressure(1013.25, { pressure: 'hPa' }), '1013 hPa');
  assert.equal(fmtPrecip(25.4, { distance: 'imperial' }), '1.00 in');
  assert.equal(fmtPrecip(0.05, { distance: 'metric' }), '<0.1 mm');
  assert.equal(fmtDistance(24140, { distance: 'imperial' }), '15 mi');
  assert.equal(defaultUnits('en-US').temp, 'F');
  assert.equal(defaultUnits('de-DE').temp, 'C');
});

test('weather descriptions', () => {
  assert.equal(describeCode(0).label, 'Clear');
  assert.equal(describeCode(95).icon, 'thunder');
  assert.equal(describeCode(1234).icon, 'cloudy');
  assert.equal(compass(0), 'N');
  assert.equal(compass(359), 'N');
  assert.equal(compass(225), 'SW');
  assert.equal(beaufort(0).label, 'Calm');
  assert.equal(beaufort(30).force, 5);
  assert.equal(uvCategory(7).label, 'High');
  assert.equal(usAqiCategory(42).label, 'Good');
  assert.equal(usAqiCategory(160).label, 'Unhealthy');
  assert.equal(dewPointComfort(22), 'Very humid');
});

test('pressure trend', () => {
  const now = 1_800_000_000;
  const falling = [0, 1, 2, 3].map((h) => [now - (3 - h) * 3600, 1015 - h * 1.5]);
  assert.equal(pressureTrend(falling, now).label, 'Falling fast');
  const steady = [0, 1, 2, 3].map((h) => [now - (3 - h) * 3600, 1012 + h * 0.1]);
  assert.equal(pressureTrend(steady, now).label, 'Steady');
  const rising = [0, 1, 2, 3].map((h) => [now - (3 - h) * 3600, 1000 + h * 0.6]);
  assert.equal(pressureTrend(rising, now).label, 'Rising');
  // future values are ignored
  assert.equal(pressureTrend([...steady, [now + 3600, 900]], now).label, 'Steady');
  assert.equal(pressureTrend([], now).label, 'Unknown');
});

test('moon phase', () => {
  assert.equal(moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14))).name, 'New moon');
  // Full moon on 2024-04-23 23:49 UTC
  const full = moonPhase(new Date(Date.UTC(2024, 3, 23, 23, 49)));
  assert.equal(full.name, 'Full moon');
  assert.ok(full.illumination > 0.98);
});

test('near-term precipitation summary', () => {
  const now = 1_800_000_000;
  const times = Array.from({ length: 10 }, (_, i) => now - 300 + i * 900);
  const dry = nearTermPrecip(times, times.map(() => 0), now);
  assert.match(dry.summary, /No precipitation/);
  const later = nearTermPrecip(times, [0, 0, 0, 0.4, 0.5, 0, 0, 0, 0, 0], now);
  assert.match(later.summary, /starting in about 40 min/);
  const now2 = nearTermPrecip(times, [0.3, 0.2, 0, 0, 0, 0, 0, 0, 0, 0], now);
  assert.match(now2.summary, /easing in about 25 min/);
  assert.equal(nearTermPrecip(null, null, now).available, false);
});

test('current hour lookup', () => {
  assert.equal(currentHourIndex([100, 200, 300], 250), 1);
  assert.equal(currentHourIndex([100, 200, 300], 50), 0);
  assert.equal(currentHourIndex([], 50), -1);
});

test('NWS alerts are only requested for US locations', () => {
  assert.equal(inNwsArea({ lat: 37.77, lon: -122.42 }), true); // San Francisco
  assert.equal(inNwsArea({ lat: 61.2, lon: -149.9 }), true); // Anchorage
  assert.equal(inNwsArea({ lat: 21.3, lon: -157.85 }), true); // Honolulu
  assert.equal(inNwsArea({ lat: 51.5, lon: -0.12 }), false); // London
});
