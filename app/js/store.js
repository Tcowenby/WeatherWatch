// Everything the app remembers is kept on this phone only, in localStorage.
// The exact GPS position is never stored: only the fuzzed area.

import { defaultUnits } from './units.js';
import { DEFAULT_PRECISION } from './privacy.js';

const KEY = 'ww.v1';

const DEFAULTS = () => ({
  units: defaultUnits(),
  precision: DEFAULT_PRECISION,
  model: 'best_match',
  alerts: true,
  airQuality: true,
  places: [], // saved places from search: {id, name, region, lat, lon}
  active: 'here', // 'here' or a saved place id
  lastHere: null, // fuzzed {lat, lon} of the last GPS fix
  map: { base: 'auto', overlays: ['radar'], center: null, zoom: null },
});

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS();
    const saved = JSON.parse(raw);
    const d = DEFAULTS();
    return { ...d, ...saved, units: { ...d.units, ...saved.units }, map: { ...d.map, ...saved.map } };
  } catch {
    return DEFAULTS();
  }
}

let state = read();
const listeners = new Set();

export const store = {
  get: () => state,
  set(patch) {
    state = { ...state, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch { /* storage full or disabled */ }
    listeners.forEach((fn) => fn(state));
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  wipe() {
    try {
      localStorage.clear();
    } catch { /* ignore */ }
    state = DEFAULTS();
    listeners.forEach((fn) => fn(state));
  },
};

// Last forecast per place, so the app opens instantly and works offline.
const CACHE_KEY = 'ww.cache.v1';

export function cacheForecast(placeKey, payload) {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    all[placeKey] = { ...payload, savedAt: Date.now() };
    // keep the 6 most recent
    const keys = Object.keys(all).sort((a, b) => all[b].savedAt - all[a].savedAt);
    keys.slice(6).forEach((k) => delete all[k]);
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}

export function cachedForecast(placeKey) {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}')[placeKey] || null;
  } catch {
    return null;
  }
}
