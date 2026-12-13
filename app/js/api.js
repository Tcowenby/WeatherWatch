// Every network request the app makes lives in this file.
// The caller passes in a location that is already fuzzed (see privacy.js).
// No API keys, no accounts, no cookies, no referrer, no analytics.

import { PRIVATE_FETCH } from './privacy.js';

export const HOSTS = {
  forecast: 'https://api.open-meteo.com/v1/forecast',
  air: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  geocode: 'https://geocoding-api.open-meteo.com/v1/search',
  nwsAlerts: 'https://api.weather.gov/alerts/active',
  rainviewer: 'https://api.rainviewer.com/public/weather-maps.json',
};

export const MODELS = {
  best_match: 'Best available (automatic)',
  gfs_seamless: 'NOAA GFS + HRRR (USA)',
  ecmwf_ifs025: 'ECMWF (Europe, global)',
  icon_seamless: 'DWD ICON (Germany, global)',
  gem_seamless: 'Environment Canada GEM',
  ukmo_seamless: 'UK Met Office',
  meteofrance_seamless: 'Météo-France',
  jma_seamless: 'JMA (Japan)',
};

const CURRENT = [
  'temperature_2m', 'relative_humidity_2m', 'apparent_temperature', 'is_day', 'precipitation', 'weather_code',
  'cloud_cover', 'pressure_msl', 'surface_pressure', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
  'dew_point_2m', 'visibility', 'uv_index',
];
const HOURLY = [
  'temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'dew_point_2m', 'precipitation_probability',
  'precipitation', 'weather_code', 'pressure_msl', 'cloud_cover', 'visibility', 'wind_speed_10m',
  'wind_direction_10m', 'wind_gusts_10m', 'uv_index', 'is_day',
];
const DAILY = [
  'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'apparent_temperature_max', 'apparent_temperature_min',
  'sunrise', 'sunset', 'daylight_duration', 'uv_index_max', 'precipitation_sum', 'precipitation_probability_max',
  'wind_speed_10m_max', 'wind_gusts_10m_max', 'wind_direction_10m_dominant',
];

async function getJSON(url, { timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...PRIVATE_FETCH, signal: ctrl.signal });
    if (!res.ok) {
      let reason = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body && body.reason) reason = body.reason;
      } catch { /* not JSON */ }
      const err = new Error(reason);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function forecastUrl({ lat, lon }, model = 'best_match') {
  const p = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: CURRENT.join(','),
    hourly: HOURLY.join(','),
    daily: DAILY.join(','),
    minutely_15: 'precipitation',
    forecast_minutely_15: '24',
    past_days: '1',
    forecast_days: '10',
    timezone: 'auto',
    timeformat: 'unixtime',
  });
  if (model && model !== 'best_match') p.set('models', model);
  return `${HOSTS.forecast}?${p}`;
}

export function getForecast(loc, model) {
  return getJSON(forecastUrl(loc, model));
}

export function getAirQuality({ lat, lon }) {
  const p = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide',
    timezone: 'auto',
    timeformat: 'unixtime',
  });
  return getJSON(`${HOSTS.air}?${p}`);
}

/** Rough bounding boxes for US states and territories, where NWS issues alerts. */
export function inNwsArea({ lat, lon }) {
  const boxes = [
    [24, 50, -125, -66], // lower 48
    [51, 72, -180, -129], // Alaska
    [18.5, 22.5, -161, -154], // Hawaii
    [17.5, 18.6, -67.5, -64.5], // Puerto Rico & USVI
    [13, 21, 144, 146.5], // Guam & N. Mariana Islands
    [-14.6, -11, -171, -168], // American Samoa
  ];
  return boxes.some(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e);
}

/** Active official US weather alerts (National Weather Service). Returns [] outside the US. */
export async function getAlerts(loc) {
  if (!inNwsArea(loc)) return [];
  const url = `${HOSTS.nwsAlerts}?point=${loc.lat.toFixed(4)},${loc.lon.toFixed(4)}`;
  const data = await getJSON(url);
  return (data.features || []).map((f) => ({
    id: f.id,
    event: f.properties.event,
    severity: f.properties.severity,
    urgency: f.properties.urgency,
    headline: f.properties.headline,
    description: f.properties.description,
    instruction: f.properties.instruction,
    ends: f.properties.ends || f.properties.expires,
    area: f.properties.areaDesc,
    sender: f.properties.senderName,
    geometry: f.geometry,
  }));
}

/** Alerts covering an area, for the map overlay. */
export async function getAlertsForArea(bounds) {
  const url = `${HOSTS.nwsAlerts}?status=actual&message_type=alert,update`;
  const data = await getJSON(url, { timeoutMs: 25000 });
  const { south, north, west, east } = bounds;
  return (data.features || []).filter((f) => {
    if (!f.geometry) return false;
    const coords = f.geometry.type === 'Polygon' ? f.geometry.coordinates.flat() : f.geometry.coordinates.flat(2);
    return coords.some(([x, y]) => y >= south && y <= north && x >= west && x <= east);
  });
}

/** Place search. Only the text you type is sent, never your location. */
export async function searchPlaces(query) {
  const p = new URLSearchParams({ name: query, count: '8', language: 'en', format: 'json' });
  const data = await getJSON(`${HOSTS.geocode}?${p}`);
  return (data.results || []).map((r) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

/** Current conditions for many points at once (map overlays). */
export async function getGrid(points, model = 'best_match') {
  const p = new URLSearchParams({
    latitude: points.map((x) => x.lat.toFixed(3)).join(','),
    longitude: points.map((x) => x.lon.toFixed(3)).join(','),
    current: 'temperature_2m,relative_humidity_2m,precipitation,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,is_day',
    timezone: 'GMT',
  });
  if (model && model !== 'best_match') p.set('models', model);
  const data = await getJSON(`${HOSTS.forecast}?${p}`, { timeoutMs: 20000 });
  return Array.isArray(data) ? data : [data];
}

/** Current conditions for one point (map tap). */
export async function getPoint({ lat, lon }, model = 'best_match') {
  const [d] = await getGrid([{ lat, lon }], model);
  return d;
}

export function getRadarFrames() {
  return getJSON(HOSTS.rainviewer);
}
