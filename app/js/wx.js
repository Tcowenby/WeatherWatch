// Weather meaning: condition codes, categories, trends and astronomy.
// Pure functions only, so they can be unit-tested in Node.

// WMO weather interpretation codes used by Open-Meteo.
const CODES = {
  0: ['Clear', 'clear'],
  1: ['Mostly clear', 'clear'],
  2: ['Partly cloudy', 'partly'],
  3: ['Cloudy', 'cloudy'],
  45: ['Fog', 'fog'],
  48: ['Freezing fog', 'fog'],
  51: ['Light drizzle', 'drizzle'],
  53: ['Drizzle', 'drizzle'],
  55: ['Heavy drizzle', 'drizzle'],
  56: ['Freezing drizzle', 'freezing'],
  57: ['Heavy freezing drizzle', 'freezing'],
  61: ['Light rain', 'rain'],
  63: ['Rain', 'rain'],
  65: ['Heavy rain', 'rain'],
  66: ['Freezing rain', 'freezing'],
  67: ['Heavy freezing rain', 'freezing'],
  71: ['Light snow', 'snow'],
  73: ['Snow', 'snow'],
  75: ['Heavy snow', 'snow'],
  77: ['Snow grains', 'snow'],
  80: ['Light showers', 'rain'],
  81: ['Showers', 'rain'],
  82: ['Heavy showers', 'rain'],
  85: ['Snow showers', 'snow'],
  86: ['Heavy snow showers', 'snow'],
  95: ['Thunderstorms', 'thunder'],
  96: ['Thunderstorms with hail', 'thunder'],
  99: ['Severe thunderstorms with hail', 'thunder'],
};

export function describeCode(code) {
  const hit = CODES[code];
  return hit ? { label: hit[0], icon: hit[1] } : { label: 'Unknown', icon: 'cloudy' };
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** Compass point the wind is blowing FROM. */
export function compass(deg) {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) return '–';
  const i = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return POINTS[i];
}

const BEAUFORT = [
  [1, 'Calm'], [6, 'Light air'], [12, 'Light breeze'], [20, 'Gentle breeze'], [29, 'Moderate breeze'],
  [39, 'Fresh breeze'], [50, 'Strong breeze'], [62, 'Near gale'], [75, 'Gale'], [89, 'Strong gale'],
  [103, 'Storm'], [118, 'Violent storm'], [Infinity, 'Hurricane force'],
];

/** Beaufort scale from km/h. */
export function beaufort(kmh) {
  if (typeof kmh !== 'number' || !Number.isFinite(kmh)) return { force: null, label: '–' };
  const i = BEAUFORT.findIndex(([max]) => kmh < max);
  return { force: i, label: BEAUFORT[i][1] };
}

export function uvCategory(uv) {
  if (typeof uv !== 'number' || !Number.isFinite(uv)) return { label: '–', level: 0, advice: '' };
  const v = Math.round(uv);
  if (v <= 2) return { label: 'Low', level: 1, advice: 'No protection needed.' };
  if (v <= 5) return { label: 'Moderate', level: 2, advice: 'Sunscreen and shade around midday.' };
  if (v <= 7) return { label: 'High', level: 3, advice: 'Cover up. Limit time in midday sun.' };
  if (v <= 10) return { label: 'Very high', level: 4, advice: 'Extra protection. Avoid midday sun.' };
  return { label: 'Extreme', level: 5, advice: 'Stay inside around midday if you can.' };
}

export function usAqiCategory(aqi) {
  if (typeof aqi !== 'number' || !Number.isFinite(aqi)) return { label: '–', level: 0, advice: '' };
  if (aqi <= 50) return { label: 'Good', level: 1, advice: 'Air quality is fine for everyone.' };
  if (aqi <= 100) return { label: 'Moderate', level: 2, advice: 'Unusually sensitive people should take it easy outdoors.' };
  if (aqi <= 150) return { label: 'Unhealthy for sensitive groups', level: 3, advice: 'Sensitive groups should reduce long outdoor exertion.' };
  if (aqi <= 200) return { label: 'Unhealthy', level: 4, advice: 'Everyone should reduce long outdoor exertion.' };
  if (aqi <= 300) return { label: 'Very unhealthy', level: 5, advice: 'Avoid long outdoor exertion.' };
  return { label: 'Hazardous', level: 6, advice: 'Stay indoors and keep activity low.' };
}

/** How the air feels, from the dew point in °C. */
export function dewPointComfort(c) {
  if (typeof c !== 'number' || !Number.isFinite(c)) return '–';
  if (c < 5) return 'Dry';
  if (c < 13) return 'Comfortable';
  if (c < 16) return 'Pleasant';
  if (c < 18) return 'A bit humid';
  if (c < 21) return 'Humid';
  if (c < 24) return 'Very humid';
  return 'Oppressive';
}

/**
 * Barometric trend over about 3 hours.
 * `series` is an array of [unixSeconds, hPa], sorted by time.
 */
export function pressureTrend(series, nowSec) {
  const pts = (series || []).filter(([t, p]) => typeof p === 'number' && Number.isFinite(p) && t <= nowSec);
  if (pts.length < 2) return { change: null, label: 'Unknown', arrow: '', meaning: '' };
  const now = pts[pts.length - 1];
  const target = now[0] - 3 * 3600;
  let past = pts[0];
  for (const p of pts) if (Math.abs(p[0] - target) < Math.abs(past[0] - target)) past = p;
  const hours = (now[0] - past[0]) / 3600;
  if (hours < 1) return { change: null, label: 'Unknown', arrow: '', meaning: '' };
  const change = ((now[1] - past[1]) / hours) * 3; // normalised to 3 h
  if (change >= 3.5) return { change, label: 'Rising fast', arrow: '⇈', meaning: 'Clearing, often windy.' };
  if (change >= 1) return { change, label: 'Rising', arrow: '↑', meaning: 'Weather likely improving.' };
  if (change <= -3.5) return { change, label: 'Falling fast', arrow: '⇊', meaning: 'Storm or strong wind possible.' };
  if (change <= -1) return { change, label: 'Falling', arrow: '↓', meaning: 'Clouds or rain may be on the way.' };
  return { change, label: 'Steady', arrow: '→', meaning: 'Little change expected.' };
}

export function visibilityLabel(m) {
  if (typeof m !== 'number' || !Number.isFinite(m)) return '–';
  if (m < 1000) return 'Fog. Very poor';
  if (m < 4000) return 'Poor';
  if (m < 10000) return 'Moderate';
  if (m < 20000) return 'Good';
  return 'Very good';
}

export function cloudLabel(pct) {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return '–';
  if (pct < 10) return 'Clear sky';
  if (pct < 30) return 'Few clouds';
  if (pct < 60) return 'Scattered clouds';
  if (pct < 90) return 'Mostly cloudy';
  return 'Overcast';
}

// --- Moon -----------------------------------------------------------------

const SYNODIC = 29.530588853;
const KNOWN_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14) / 1000; // seconds

/** Moon phase for a Date: fraction 0..1 (0 = new, 0.5 = full), illumination 0..1, name. */
export function moonPhase(date = new Date()) {
  const days = (date.getTime() / 1000 - KNOWN_NEW_MOON) / 86400;
  let phase = (days % SYNODIC) / SYNODIC;
  if (phase < 0) phase += 1;
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const names = [
    [0.0339, 'New moon'], [0.2161, 'Waxing crescent'], [0.2839, 'First quarter'], [0.4661, 'Waxing gibbous'],
    [0.5339, 'Full moon'], [0.7161, 'Waning gibbous'], [0.7839, 'Last quarter'], [0.9661, 'Waning crescent'], [1.01, 'New moon'],
  ];
  const name = names.find(([max]) => phase < max)[1];
  return { phase, illumination, name };
}

// --- Rain in the next couple of hours --------------------------------------

/**
 * Summarise near-term precipitation from 15-minute data.
 * times: unix seconds, mm: precipitation per 15 min.
 */
export function nearTermPrecip(times, mm, nowSec, { horizonMin = 120, threshold = 0.05 } = {}) {
  if (!Array.isArray(times) || !Array.isArray(mm)) return { available: false };
  const slots = [];
  for (let i = 0; i < times.length; i++) {
    const end = times[i] + 900;
    if (end <= nowSec) continue;
    if (times[i] > nowSec + horizonMin * 60) break;
    slots.push({ t: times[i], mm: typeof mm[i] === 'number' ? mm[i] : 0 });
  }
  if (!slots.length) return { available: false };
  const wet = slots.map((s) => s.mm >= threshold);
  const minsUntil = (t) => Math.max(0, Math.round((t - nowSec) / 60 / 5) * 5);
  let summary;
  if (!wet.some(Boolean)) {
    summary = `No precipitation expected in the next ${Math.round(horizonMin / 60)} hours.`;
  } else if (wet[0]) {
    const stop = wet.indexOf(false);
    summary = stop === -1 ? 'Precipitation continuing for the next couple of hours.' : `Precipitation easing in about ${minsUntil(slots[stop].t)} min.`;
  } else {
    const start = wet.indexOf(true);
    const m = minsUntil(slots[start].t);
    summary = m <= 5 ? 'Precipitation starting any minute.' : `Precipitation likely starting in about ${m} min.`;
  }
  return { available: true, slots, summary, max: Math.max(...slots.map((s) => s.mm)) };
}

/** Index of the hourly slot that contains `nowSec`. */
export function currentHourIndex(times, nowSec) {
  if (!Array.isArray(times) || !times.length) return -1;
  let idx = 0;
  for (let i = 0; i < times.length; i++) {
    if (times[i] <= nowSec) idx = i;
    else break;
  }
  return idx;
}

/** Background theme for the current conditions. */
export function skyTheme(icon, isDay) {
  if (icon === 'thunder') return 'storm';
  if (icon === 'rain' || icon === 'drizzle' || icon === 'freezing') return isDay ? 'rain' : 'rain-night';
  if (icon === 'snow') return isDay ? 'snow' : 'snow-night';
  if (icon === 'fog' || icon === 'cloudy') return isDay ? 'overcast' : 'overcast-night';
  return isDay ? 'clear' : 'night';
}
