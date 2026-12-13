// Location privacy.
//
// Your phone's exact GPS position never leaves the device. Before any request
// goes out, the position is snapped to a grid, so a weather service only learns
// roughly which area you are in, not your address. Weather models work on grids
// of about 1–13 km, so a 3 km grid costs almost no accuracy.

export const PRECISION = {
  fine: { step: 0.01, label: 'About 1 km', note: 'Neighborhood. Best for very local forecasts.' },
  balanced: { step: 0.025, label: 'About 3 km', note: 'Recommended. Matches the finest forecast models.' },
  coarse: { step: 0.1, label: 'About 11 km', note: 'Town level. Most private.' },
};

export const DEFAULT_PRECISION = 'balanced';

/** Snap one coordinate to a grid of `step` degrees. */
export function snap(value, step) {
  const snapped = Math.round(value / step) * step;
  // Remove floating-point noise (0.30000000000000004) and keep 4 decimals.
  return Math.round(snapped * 1e4) / 1e4;
}

/** Return a location that is safe to send off the device. */
export function fuzz(lat, lon, level = DEFAULT_PRECISION) {
  const step = (PRECISION[level] || PRECISION[DEFAULT_PRECISION]).step;
  let la = snap(lat, step);
  let lo = snap(lon, step);
  la = Math.max(-90, Math.min(90, la));
  if (lo > 180) lo -= 360;
  if (lo < -180) lo += 360;
  return { lat: la, lon: lo };
}

/** Rough radius in km of the area a fuzzed location could come from. */
export function fuzzRadiusKm(level = DEFAULT_PRECISION) {
  const step = (PRECISION[level] || PRECISION[DEFAULT_PRECISION]).step;
  return (step * 111.32) / 2;
}

/** Options added to every outgoing request: no cookies, no referrer, no caching by the browser. */
export const PRIVATE_FETCH = Object.freeze({
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
  cache: 'no-store',
  mode: 'cors',
});
