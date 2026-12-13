// Unit conversion and formatting. All data is fetched in metric and converted
// here, so switching units never needs a new request.

export const UNIT_OPTIONS = {
  temp: { F: '°F', C: '°C' },
  wind: { mph: 'mph', kmh: 'km/h', ms: 'm/s', kn: 'knots' },
  pressure: { inHg: 'inHg', hPa: 'hPa', mmHg: 'mmHg' },
  distance: { imperial: 'Miles & inches', metric: 'Kilometers & mm' },
};

const IMPERIAL_REGIONS = new Set(['US', 'LR', 'MM', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM']);

export function defaultUnits(locale = (globalThis.navigator && navigator.language) || 'en-US') {
  let region = '';
  try {
    region = new Intl.Locale(locale).maximize().region || '';
  } catch {
    region = (locale.split('-')[1] || '').toUpperCase();
  }
  const imperial = IMPERIAL_REGIONS.has(region);
  return {
    temp: imperial ? 'F' : 'C',
    wind: imperial ? 'mph' : region === 'GB' ? 'mph' : 'kmh',
    pressure: imperial ? 'inHg' : 'hPa',
    distance: imperial || region === 'GB' ? 'imperial' : 'metric',
  };
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);

export function convertTemp(c, unit) {
  if (!num(c)) return null;
  return unit === 'F' ? (c * 9) / 5 + 32 : c;
}

/** Convert a temperature difference (e.g. spread), not an absolute value. */
export function convertTempDelta(c, unit) {
  if (!num(c)) return null;
  return unit === 'F' ? (c * 9) / 5 : c;
}

export function convertSpeed(kmh, unit) {
  if (!num(kmh)) return null;
  switch (unit) {
    case 'mph': return kmh / 1.609344;
    case 'ms': return kmh / 3.6;
    case 'kn': return kmh / 1.852;
    default: return kmh;
  }
}

export function convertPressure(hPa, unit) {
  if (!num(hPa)) return null;
  switch (unit) {
    case 'inHg': return hPa * 0.0295299830714;
    case 'mmHg': return hPa * 0.750061683;
    default: return hPa;
  }
}

export function convertDistance(m, system) {
  if (!num(m)) return null;
  return system === 'imperial' ? m / 1609.344 : m / 1000;
}

export function convertPrecip(mm, system) {
  if (!num(mm)) return null;
  return system === 'imperial' ? mm / 25.4 : mm;
}

const dash = '–';

export function fmtTemp(c, u, { unit = false } = {}) {
  const v = convertTemp(c, u.temp);
  if (v === null) return dash;
  return `${Math.round(v)}°${unit ? u.temp : ''}`;
}

export function fmtSpeed(kmh, u, { unit = true } = {}) {
  const v = convertSpeed(kmh, u.wind);
  if (v === null) return dash;
  const n = u.wind === 'ms' ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString();
  return unit ? `${n} ${UNIT_OPTIONS.wind[u.wind]}` : n;
}

export function fmtPressure(hPa, u, { unit = true } = {}) {
  const v = convertPressure(hPa, u.pressure);
  if (v === null) return dash;
  const n = u.pressure === 'inHg' ? v.toFixed(2) : Math.round(v).toString();
  return unit ? `${n} ${u.pressure}` : n;
}

export function fmtDistance(m, u) {
  const v = convertDistance(m, u.distance);
  if (v === null) return dash;
  const label = u.distance === 'imperial' ? 'mi' : 'km';
  if (v >= 10) return `${Math.round(v)} ${label}`;
  return `${(Math.round(v * 10) / 10).toString()} ${label}`;
}

export function fmtPrecip(mm, u) {
  const v = convertPrecip(mm, u.distance);
  if (v === null) return dash;
  if (u.distance === 'imperial') {
    if (v > 0 && v < 0.01) return '<0.01 in';
    return `${v.toFixed(2)} in`;
  }
  if (v > 0 && v < 0.1) return '<0.1 mm';
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} mm`;
}

export function fmtPct(v) {
  return num(v) ? `${Math.round(v)}%` : dash;
}
