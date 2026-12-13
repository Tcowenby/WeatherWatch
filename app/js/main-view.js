// Renders the Main tab: current conditions, forecasts and detail tiles.

import { weatherIcon, glyph } from './icons.js';
import {
  describeCode, compass, beaufort, uvCategory, usAqiCategory, dewPointComfort, pressureTrend,
  visibilityLabel, cloudLabel, moonPhase, nearTermPrecip, currentHourIndex,
} from './wx.js';
import {
  fmtTemp, fmtSpeed, fmtPressure, fmtDistance, fmtPrecip, fmtPct, convertTempDelta, convertPressure,
} from './units.js';
import { MODELS } from './api.js';
import { fuzzRadiusKm } from './privacy.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function timeFmt(tz, opts) {
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone: tz, ...opts });
  } catch {
    return new Intl.DateTimeFormat(undefined, opts);
  }
}

/** Pick the current value, falling back to the current hourly slot. */
function pick(fc, key, hi) {
  const c = fc.current && fc.current[key];
  if (isNum(c)) return c;
  const h = fc.hourly && fc.hourly[key];
  return h && isNum(h[hi]) ? h[hi] : null;
}

/** One-line outlook for the next 12 hours. */
function outlook(fc, hi, tz) {
  const h = fc.hourly;
  const hour = timeFmt(tz, { hour: 'numeric' });
  for (let i = hi + 1; i < Math.min(h.time.length, hi + 13); i++) {
    const code = h.weather_code[i];
    const prob = h.precipitation_probability ? h.precipitation_probability[i] : null;
    if (code >= 95) return `Thunderstorms possible around ${hour.format(h.time[i] * 1000)}.`;
    if ((isNum(prob) && prob >= 50) || (code >= 51 && h.precipitation[i] >= 0.3)) {
      const d = describeCode(code);
      const what = d.icon === 'snow' ? 'Snow' : d.icon === 'freezing' ? 'Freezing rain' : 'Rain';
      return `${what} likely around ${hour.format(h.time[i] * 1000)}${isNum(prob) ? ` (${prob}%)` : ''}.`;
    }
  }
  const gusts = h.wind_gusts_10m.slice(hi, hi + 12).filter(isNum);
  if (gusts.length && Math.max(...gusts) >= 50) return 'Strong gusts expected in the next 12 hours.';
  return 'No precipitation expected in the next 12 hours.';
}

function hero(fc, hi, ctx) {
  const { u, place } = ctx;
  const code = pick(fc, 'weather_code', hi);
  const isDay = pick(fc, 'is_day', hi) !== 0;
  const d = describeCode(code);
  const di = ctx.dayIndex;
  const hiT = fc.daily.temperature_2m_max[di];
  const loT = fc.daily.temperature_2m_min[di];
  return `
  <section class="hero card-glass" aria-label="Current conditions">
    <button class="place-btn" data-action="places" aria-label="Change place">
      ${place.here ? glyph('locate', 16) : glyph('pin', 16)}
      <span class="place-name">${esc(place.name)}</span>
      ${glyph('chevron', 14)}
    </button>
    <div class="hero-main">
      <div class="hero-icon">${weatherIcon(d.icon, isDay, { size: 112, title: d.label })}</div>
      <div class="hero-temp" aria-label="Temperature ${fmtTemp(pick(fc, 'temperature_2m', hi), u, { unit: true })}">${fmtTemp(pick(fc, 'temperature_2m', hi), u)}</div>
    </div>
    <div class="hero-cond">${esc(d.label)}</div>
    <div class="hero-sub">H ${fmtTemp(hiT, u)} · L ${fmtTemp(loT, u)} · Feels like ${fmtTemp(pick(fc, 'apparent_temperature', hi), u)}</div>
    <div class="hero-outlook">${esc(outlook(fc, hi, ctx.tz))}</div>
  </section>`;
}

function alertsBlock(alerts, tz) {
  if (!alerts || !alerts.length) return '';
  const when = timeFmt(tz, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return `<section class="alerts" aria-label="Weather alerts">${alerts.map((a) => `
    <details class="alert sev-${esc((a.severity || 'unknown').toLowerCase())}">
      <summary>${glyph('warn', 18)}<span><strong>${esc(a.event)}</strong>${a.ends ? `<small>Until ${esc(when.format(new Date(a.ends)))}</small>` : ''}</span></summary>
      <div class="alert-body">
        ${a.headline ? `<p class="alert-head">${esc(a.headline)}</p>` : ''}
        ${a.description ? `<p>${esc(a.description).replace(/\n\n/g, '</p><p>').replace(/\n/g, ' ')}</p>` : ''}
        ${a.instruction ? `<p><strong>What to do:</strong> ${esc(a.instruction).replace(/\n/g, ' ')}</p>` : ''}
        <p class="muted">${esc(a.sender || 'National Weather Service')}</p>
      </div>
    </details>`).join('')}</section>`;
}

function nearTerm(fc, now, ctx) {
  const m = fc.minutely_15;
  if (!m) return '';
  const r = nearTermPrecip(m.time, m.precipitation, now);
  if (!r.available) return '';
  const tick = timeFmt(ctx.tz, { hour: 'numeric', minute: '2-digit' });
  const scale = Math.max(r.max, 1); // 1 mm per 15 min ≈ heavy rain
  const bars = r.slots.map((s) => {
    const h = s.mm <= 0 ? 2 : Math.max(8, Math.min(100, (s.mm / scale) * 100));
    return `<div class="nb" title="${tick.format(s.t * 1000)}: ${fmtPrecip(s.mm, ctx.u)}"><i style="height:${h}%"></i></div>`;
  }).join('');
  return `
  <section class="card near" aria-label="Next two hours">
    <h2>Next 2 hours</h2>
    <p class="near-sum">${esc(r.summary)}</p>
    <div class="near-bars" aria-hidden="true">${bars}</div>
    <div class="near-axis"><span>Now</span><span>${tick.format((r.slots[Math.floor(r.slots.length / 2)] || r.slots[0]).t * 1000)}</span><span>${tick.format(r.slots[r.slots.length - 1].t * 1000)}</span></div>
  </section>`;
}

function hourly(fc, hi, ctx) {
  const h = fc.hourly;
  const hour = timeFmt(ctx.tz, { hour: 'numeric' });
  const sunTimes = [];
  for (let i = ctx.dayIndex; i < Math.min(fc.daily.time.length, ctx.dayIndex + 3); i++) {
    if (isNum(fc.daily.sunrise[i])) sunTimes.push({ t: fc.daily.sunrise[i], kind: 'Sunrise' });
    if (isNum(fc.daily.sunset[i])) sunTimes.push({ t: fc.daily.sunset[i], kind: 'Sunset' });
  }
  const cells = [];
  const end = Math.min(h.time.length, hi + 26);
  const tf = timeFmt(ctx.tz, { hour: 'numeric', minute: '2-digit' });
  for (let i = hi; i < end; i++) {
    const d = describeCode(h.weather_code[i]);
    const prob = h.precipitation_probability ? h.precipitation_probability[i] : null;
    cells.push(`
      <li class="hr${i === hi ? ' now' : ''}">
        <span class="hr-t">${i === hi ? 'Now' : hour.format(h.time[i] * 1000)}</span>
        ${weatherIcon(d.icon, h.is_day[i] !== 0, { size: 34, title: d.label })}
        <span class="hr-p">${isNum(prob) && prob >= 10 ? `${prob}%` : '&nbsp;'}</span>
        <span class="hr-temp">${fmtTemp(h.temperature_2m[i], ctx.u)}</span>
      </li>`);
    const next = h.time[i] + 3600;
    for (const s of sunTimes) {
      if (s.t > h.time[i] && s.t < next && i + 1 < end) {
        cells.push(`
          <li class="hr sunev">
            <span class="hr-t">${tf.format(s.t * 1000)}</span>
            ${weatherIcon('clear', true, { size: 34, title: s.kind })}
            <span class="hr-p">&nbsp;</span>
            <span class="hr-temp small">${s.kind}</span>
          </li>`);
      }
    }
  }
  return `
  <section class="card" aria-label="Hourly forecast">
    <h2>Hourly</h2>
    <ul class="hours">${cells.join('')}</ul>
  </section>`;
}

function daily(fc, ctx) {
  const d = fc.daily;
  const start = ctx.dayIndex;
  const days = [];
  for (let i = start; i < d.time.length; i++) days.push(i);
  const lows = days.map((i) => d.temperature_2m_min[i]).filter(isNum);
  const highs = days.map((i) => d.temperature_2m_max[i]).filter(isNum);
  const min = Math.min(...lows), max = Math.max(...highs);
  const span = Math.max(1, max - min);
  const dayName = timeFmt(ctx.tz, { weekday: 'short' });
  const nowTemp = pick(fc, 'temperature_2m', ctx.hi);
  const rows = days.map((i) => {
    const c = describeCode(d.weather_code[i]);
    const lo = d.temperature_2m_min[i], hi = d.temperature_2m_max[i];
    const left = ((lo - min) / span) * 100, width = ((hi - lo) / span) * 100;
    const prob = d.precipitation_probability_max[i];
    const dot = i === start && isNum(nowTemp) ? `<b class="now-dot" style="left:${Math.max(0, Math.min(100, ((nowTemp - min) / span) * 100))}%"></b>` : '';
    return `
      <li class="day">
        <span class="day-n">${i === start ? 'Today' : dayName.format(d.time[i] * 1000)}</span>
        <span class="day-i">${weatherIcon(c.icon, true, { size: 30, title: c.label })}${isNum(prob) && prob >= 20 ? `<small>${prob}%</small>` : ''}</span>
        <span class="day-lo">${fmtTemp(lo, ctx.u)}</span>
        <span class="range"><i style="left:${left}%;width:${width}%;--lo:${tempColor(lo)};--hi:${tempColor(hi)}"></i>${dot}</span>
        <span class="day-hi">${fmtTemp(hi, ctx.u)}</span>
      </li>`;
  }).join('');
  return `
  <section class="card" aria-label="10-day forecast">
    <h2>${days.length}-day forecast</h2>
    <ul class="days">${rows}</ul>
  </section>`;
}

/** Color for a temperature in °C (used for range bars and the map). */
export function tempColor(c) {
  const stops = [
    [-30, [145, 90, 220]], [-15, [90, 120, 245]], [0, [80, 190, 250]], [10, [90, 220, 170]],
    [20, [250, 220, 90]], [30, [250, 140, 60]], [40, [230, 60, 60]],
  ];
  if (!isNum(c)) return 'rgb(150,150,150)';
  if (c <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) {
    if (c <= stops[i][0]) {
      const [t0, a] = stops[i - 1], [t1, b] = stops[i];
      const f = (c - t0) / (t1 - t0);
      return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',')})`;
    }
  }
  return `rgb(${stops[stops.length - 1][1]})`;
}

function tile(cls, title, body, label = title) {
  return `<section class="tile ${cls}" aria-label="${esc(label)}"><h3>${title}</h3>${body}</section>`;
}

function windTile(fc, hi, u) {
  const speed = pick(fc, 'wind_speed_10m', hi);
  const gust = pick(fc, 'wind_gusts_10m', hi);
  const dir = pick(fc, 'wind_direction_10m', hi);
  const bf = beaufort(speed);
  const rot = isNum(dir) ? (dir + 180) % 360 : 0;
  const ticks = Array.from({ length: 36 }, (_, i) => {
    const a = (i * 10 * Math.PI) / 180, r1 = i % 9 === 0 ? 39 : 42;
    return `<line x1="${50 + Math.sin(a) * r1}" y1="${50 - Math.cos(a) * r1}" x2="${50 + Math.sin(a) * 46}" y2="${50 - Math.cos(a) * 46}"/>`;
  }).join('');
  const dial = `
    <svg class="compass" viewBox="0 0 100 100" aria-hidden="true">
      <g class="ticks">${ticks}</g>
      <text x="50" y="16" class="cp">N</text><text x="86" y="53.5" class="cp">E</text><text x="50" y="91" class="cp">S</text><text x="14" y="53.5" class="cp">W</text>
      ${isNum(dir) ? `<g transform="rotate(${rot} 50 50)"><path class="arrow" d="M50 14l7 13h-5v8h-4v-8h-5z"/><rect x="48" y="65" width="4" height="12" rx="2" class="arrow-tail"/></g>` : ''}
      <circle cx="50" cy="50" r="15" class="hub"/>
      <text x="50" y="49" class="cs">${esc(fmtSpeed(speed, u, { unit: false }))}</text>
      <text x="50" y="58" class="cu">${esc(u.wind === 'kmh' ? 'km/h' : u.wind === 'ms' ? 'm/s' : u.wind === 'kn' ? 'kn' : 'mph')}</text>
    </svg>`;
  return tile('t-wind wide', 'Wind', `
    <div class="wind-wrap">
      ${dial}
      <dl class="kv">
        <div><dt>Wind</dt><dd>${fmtSpeed(speed, u)}</dd></div>
        <div><dt>Gusts</dt><dd>${fmtSpeed(gust, u)}</dd></div>
        <div><dt>From</dt><dd>${compass(dir)}${isNum(dir) ? ` (${Math.round(dir)}°)` : ''}</dd></div>
        <div><dt>Force</dt><dd>${bf.force ?? '–'} · ${bf.label}</dd></div>
      </dl>
    </div>`);
}

function humidityTile(fc, hi, u) {
  const rh = pick(fc, 'relative_humidity_2m', hi);
  const dp = pick(fc, 'dew_point_2m', hi);
  return tile('t-hum', 'Humidity', `
    <div class="big">${fmtPct(rh)}</div>
    <div class="meter"><i style="width:${isNum(rh) ? rh : 0}%"></i></div>
    <p>Dew point ${fmtTemp(dp, u)}</p>
    <p class="muted">${dewPointComfort(dp)}</p>`);
}

function uvTile(fc, hi, ctx) {
  const uv = pick(fc, 'uv_index', hi);
  const cat = uvCategory(uv);
  const max = fc.daily.uv_index_max[ctx.dayIndex];
  const pos = isNum(uv) ? Math.min(100, (uv / 12) * 100) : 0;
  return tile('t-uv', 'UV index', `
    <div class="big">${isNum(uv) ? Math.round(uv) : '–'}<span class="big-sub">${cat.label}</span></div>
    <div class="scale uv-scale"><b style="left:${pos}%"></b></div>
    <p>${isNum(max) ? `Today's high: ${Math.round(max)} (${uvCategory(max).label.toLowerCase()})` : ''}</p>
    <p class="muted">${esc(cat.advice)}</p>`);
}

function pressureChange(hPa, u) {
  const v = convertPressure(hPa, u.pressure);
  const s = u.pressure === 'inHg' ? Math.abs(v).toFixed(2) : Math.abs(v).toFixed(1);
  return `${hPa >= 0 ? '+' : '−'}${s}`;
}

function pressureTile(fc, hi, now, u) {
  const p = pick(fc, 'pressure_msl', hi);
  const h = fc.hourly;
  const series = h.time.map((t, i) => [t, h.pressure_msl[i]]);
  const tr = pressureTrend(series, now);
  // gauge 960–1050 hPa across a 240° arc
  const lo = 960, hiP = 1050;
  const frac = isNum(p) ? Math.max(0, Math.min(1, (p - lo) / (hiP - lo))) : 0.5;
  const ang = -120 + frac * 240;
  const arc = (a0, a1) => {
    const r = 40, rad = (a) => ((a - 90) * Math.PI) / 180;
    const x0 = 50 + r * Math.cos(rad(a0)), y0 = 55 + r * Math.sin(rad(a0));
    const x1 = 50 + r * Math.cos(rad(a1)), y1 = 55 + r * Math.sin(rad(a1));
    return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  return tile('t-pres', 'Pressure', `
    <svg class="gauge" viewBox="0 0 100 78" aria-hidden="true">
      <path d="${arc(-120, 120)}" class="g-track"/>
      <path d="${arc(-120, ang)}" class="g-fill"/>
      <g transform="rotate(${ang} 50 55)"><line x1="50" y1="55" x2="50" y2="22" class="g-needle"/></g>
      <circle cx="50" cy="55" r="4" class="g-hub"/>
    </svg>
    <div class="big mid">${fmtPressure(p, u, { unit: false })}<span class="big-sub">${u.pressure}</span></div>
    <p><span class="trend">${tr.arrow}</span> ${tr.label}${isNum(tr.change) ? ` <span class="delta">${pressureChange(tr.change, u)} in 3 h</span>` : ''}</p>
    <p class="muted">${esc(tr.meaning)}</p>`);
}

function feelsTile(fc, hi, u) {
  const t = pick(fc, 'temperature_2m', hi);
  const f = pick(fc, 'apparent_temperature', hi);
  let note = 'Similar to the actual temperature.';
  if (isNum(t) && isNum(f)) {
    const diff = f - t;
    if (diff <= -2) note = (pick(fc, 'wind_speed_10m', hi) || 0) > 10 ? 'Wind makes it feel colder.' : 'Feels colder than it is.';
    else if (diff >= 2) note = (pick(fc, 'relative_humidity_2m', hi) || 0) > 50 ? 'Humidity makes it feel warmer.' : 'Sun makes it feel warmer.';
  }
  const diffTxt = isNum(t) && isNum(f) && Math.abs(f - t) >= 1 ? `${f > t ? '+' : '−'}${Math.round(Math.abs(convertTempDelta(f - t, u.temp)))}° vs actual` : '';
  return tile('t-feels', 'Feels like', `
    <div class="big">${fmtTemp(f, u)}</div>
    <p>${diffTxt || '&nbsp;'}</p>
    <p class="muted">${note}</p>`);
}

function visTile(fc, hi, u) {
  const v = pick(fc, 'visibility', hi);
  return tile('t-vis', 'Visibility', `
    <div class="big mid">${fmtDistance(v, u)}</div>
    <p class="muted">${visibilityLabel(v)}</p>`);
}

function cloudTile(fc, hi) {
  const c = pick(fc, 'cloud_cover', hi);
  return tile('t-cloud', 'Cloud cover', `
    <div class="big">${fmtPct(c)}</div>
    <div class="meter grey"><i style="width:${isNum(c) ? c : 0}%"></i></div>
    <p class="muted">${cloudLabel(c)}</p>`);
}

function precipTile(fc, ctx) {
  const d = fc.daily, i = ctx.dayIndex;
  const today = d.precipitation_sum[i], tomorrow = d.precipitation_sum[i + 1];
  const prob = d.precipitation_probability_max[i];
  return tile('t-prec', 'Precipitation', `
    <div class="big mid">${fmtPrecip(today, ctx.u)}</div>
    <p>Expected today${isNum(prob) ? ` · ${prob}% chance` : ''}</p>
    <p class="muted">${isNum(tomorrow) ? `Tomorrow: ${fmtPrecip(tomorrow, ctx.u)}` : ''}</p>`);
}

function airTile(air) {
  if (!air || !air.current) return '';
  const a = air.current.us_aqi;
  const cat = usAqiCategory(a);
  const pos = isNum(a) ? Math.min(100, (a / 300) * 100) : 0;
  return tile('t-air', 'Air quality', `
    <div class="big">${isNum(a) ? Math.round(a) : '–'}<span class="big-sub">${esc(cat.label)}</span></div>
    <div class="scale aqi-scale"><b style="left:${pos}%"></b></div>
    <p>PM2.5 ${isNum(air.current.pm2_5) ? Math.round(air.current.pm2_5) : '–'} · Ozone ${isNum(air.current.ozone) ? Math.round(air.current.ozone) : '–'} µg/m³</p>
    <p class="muted">${esc(cat.advice)}</p>`, 'Air quality (US AQI)');
}

function sunTile(fc, now, ctx) {
  const i = ctx.dayIndex;
  const rise = fc.daily.sunrise[i], set = fc.daily.sunset[i];
  const tf = timeFmt(ctx.tz, { hour: 'numeric', minute: '2-digit' });
  if (!isNum(rise) || !isNum(set)) return tile('t-sun', 'Sun', '<p class="muted">No sunrise or sunset today (polar day or night).</p>');
  const frac = Math.max(0, Math.min(1, (now - rise) / (set - rise)));
  const up = now >= rise && now <= set;
  const x = 10 + frac * 80, y = 50 - Math.sin(frac * Math.PI) * 38;
  const len = fc.daily.daylight_duration[i];
  const hrs = isNum(len) ? `${Math.floor(len / 3600)} h ${Math.round((len % 3600) / 60)} min of daylight` : '';
  return tile('t-sun wide', 'Sun', `
    <svg class="sunarc" viewBox="0 0 100 58" aria-hidden="true">
      <path d="M10 50 Q50 -26 90 50" class="arc"/>
      <line x1="4" y1="50" x2="96" y2="50" class="horizon"/>
      ${up ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" class="sundot"/>` : ''}
    </svg>
    <div class="sun-times"><span>↑ ${tf.format(rise * 1000)}</span><span>${esc(hrs)}</span><span>↓ ${tf.format(set * 1000)}</span></div>`);
}

function moonTile(now) {
  const m = moonPhase(new Date(now * 1000));
  // Draw the lit part: two half-ellipses.
  const k = Math.cos(2 * Math.PI * m.phase); // 1 new → -1 full
  const waxing = m.phase < 0.5;
  const rx = Math.abs(k) * 20;
  const lit = waxing
    ? `M30 10 A20 20 0 0 1 30 50 A${rx} 20 0 0 ${k > 0 ? 0 : 1} 30 10z`
    : `M30 10 A20 20 0 0 0 30 50 A${rx} 20 0 0 ${k > 0 ? 1 : 0} 30 10z`;
  return tile('t-moon', 'Moon', `
    <svg class="moon" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="20" class="moon-dark"/><path d="${lit}" class="moon-lit"/></svg>
    <p>${m.name}</p>
    <p class="muted">${Math.round(m.illumination * 100)}% illuminated</p>`);
}

function footer(ctx, fc) {
  const { place, settings, updated } = ctx;
  const tf = timeFmt(undefined, { hour: 'numeric', minute: '2-digit' });
  const where = place.here
    ? `Your exact position stayed on this phone. Only the area around ${place.lat.toFixed(3)}, ${place.lon.toFixed(3)} (±${fuzzRadiusKm(settings.precision).toFixed(1)} km) was sent to get this forecast.`
    : `Showing a saved place. Your own position was not used.`;
  return `
  <footer class="foot">
    <p>${glyph('shield', 16)} ${esc(where)}</p>
    <p>Forecast: Open-Meteo · ${esc(MODELS[settings.model] || settings.model)}${fc.elevation !== undefined ? ` · grid elevation ${Math.round(fc.elevation)} m` : ''}${settings.alerts ? ' · Alerts: US National Weather Service' : ''}</p>
    <p>Updated ${tf.format(updated)}${ctx.stale ? ' · <strong>offline, showing saved data</strong>' : ''}</p>
  </footer>`;
}

export function renderMain(data, ctx) {
  const fc = data.forecast;
  const now = Math.floor(Date.now() / 1000);
  const hi = Math.max(0, currentHourIndex(fc.hourly.time, now));
  const dayIndex = Math.max(0, currentHourIndex(fc.daily.time, now));
  const full = { ...ctx, hi, dayIndex, tz: fc.timezone };
  return `
    ${alertsBlock(data.alerts, fc.timezone)}
    ${hero(fc, hi, full)}
    ${nearTerm(fc, now, full)}
    ${hourly(fc, hi, full)}
    <div class="tiles">
      ${windTile(fc, hi, ctx.u)}
      ${humidityTile(fc, hi, ctx.u)}
      ${uvTile(fc, hi, full)}
      ${pressureTile(fc, hi, now, ctx.u)}
      ${feelsTile(fc, hi, ctx.u)}
      ${airTile(data.air)}
      ${visTile(fc, hi, ctx.u)}
      ${cloudTile(fc, hi)}
      ${precipTile(fc, full)}
      ${sunTile(fc, now, full)}
      ${moonTile(now)}
    </div>
    ${daily(fc, full)}
    ${footer(full, fc)}`;
}
