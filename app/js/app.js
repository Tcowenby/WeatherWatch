// WeatherWatch: app start-up, tabs, location, places and settings.

import { store, cacheForecast, cachedForecast } from './store.js';
import { fuzz, PRECISION } from './privacy.js';
import { getForecast, getAirQuality, getAlerts, searchPlaces, MODELS } from './api.js';
import { renderMain, esc } from './main-view.js';
import { glyph } from './icons.js';
import { describeCode, skyTheme, currentHourIndex } from './wx.js';
import { UNIT_OPTIONS } from './units.js';

const $ = (s, r = document) => r.querySelector(s);
const body = document.body;
const mainEl = $('#main-content');
const mainPane = $('#pane-main');

let precise = null; // exact GPS fix: memory only, never stored or sent
let current = null; // { place, data, updated, stale }
let mapApi = null;
let loading = false;
let lastLoad = 0;

const splitQuery = matchMedia('(min-width: 700px) and (min-height: 500px)');
const isSplit = () => splitQuery.matches;

// ---------------------------------------------------------------------------
// Location

function getPrecise({ fresh = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('This browser has no location access.'));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        precise = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy };
        resolve(precise);
      },
      (err) => {
        const msg = err.code === 1
          ? 'Location is turned off for WeatherWatch. You can allow it in Settings › Privacy & Security › Location Services, or search for a place instead.'
          : 'Could not find your location. Try again, or search for a place.';
        reject(new Error(msg));
      },
      // City-level accuracy is plenty for weather and saves battery.
      { enableHighAccuracy: false, timeout: 15000, maximumAge: fresh ? 0 : 10 * 60 * 1000 },
    );
  });
}

function activePlace() {
  const s = store.get();
  if (s.active !== 'here') {
    const p = s.places.find((x) => x.id === s.active);
    if (p) return { ...p, here: false };
    if (s.active === 'temp' && s.tempPlace) return { ...s.tempPlace, here: false };
  }
  return s.lastHere ? { here: true, name: 'My location', ...s.lastHere } : null;
}

// ---------------------------------------------------------------------------
// Loading data

async function load({ fresh = false } = {}) {
  if (loading) return;
  loading = true;
  body.classList.add('is-loading');
  const s = store.get();
  try {
    let place = activePlace();
    if (s.active === 'here') {
      try {
        const pos = await getPrecise({ fresh });
        const f = fuzz(pos.lat, pos.lon, s.precision);
        store.set({ lastHere: f });
        place = { here: true, name: 'My location', ...f };
        if (mapApi) mapApi.setHere(pos);
      } catch (err) {
        if (!place) {
          renderWelcome(err.message);
          return;
        }
        toast(err.message);
      }
    }
    if (!place) {
      renderWelcome();
      return;
    }
    const key = placeKey(place);
    if (!current || placeKey(current.place) !== key) {
      const cached = cachedForecast(key);
      if (cached) show({ place, data: cached.data, updated: cached.savedAt, stale: true });
      else mainEl.innerHTML = skeleton();
    }

    const loc = { lat: place.lat, lon: place.lon };
    const [fc, air, alerts] = await Promise.allSettled([
      getForecast(loc, s.model),
      s.airQuality ? getAirQuality(loc) : Promise.resolve(null),
      s.alerts ? getAlerts(loc) : Promise.resolve([]),
    ]);
    if (fc.status !== 'fulfilled') throw fc.reason;
    const data = {
      forecast: fc.value,
      air: air.status === 'fulfilled' ? air.value : null,
      alerts: alerts.status === 'fulfilled' ? alerts.value : [],
    };
    cacheForecast(key, { data });
    lastLoad = Date.now();
    show({ place, data, updated: Date.now(), stale: false });
  } catch (err) {
    if (current && current.data) {
      current.stale = true;
      show(current);
      toast(navigator.onLine === false ? 'You are offline. Showing saved weather.' : `Could not update: ${err.message}`);
    } else {
      mainEl.innerHTML = `<section class="card empty"><h2>Couldn’t load the weather</h2><p>${esc(err.message || 'Unknown error')}</p><button class="btn" data-action="retry">Try again</button></section>`;
    }
  } finally {
    loading = false;
    body.classList.remove('is-loading');
  }
}

const placeKey = (p) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

function show(state) {
  const moved = !current || placeKey(current.place) !== placeKey(state.place);
  current = state;
  const s = store.get();
  mainEl.innerHTML = renderMain(state.data, {
    u: s.units, place: state.place, settings: s, updated: state.updated, stale: state.stale,
  });
  const fc = state.data.forecast;
  const now = Date.now() / 1000;
  const hi = Math.max(0, currentHourIndex(fc.hourly.time, now));
  const code = fc.current?.weather_code ?? fc.hourly.weather_code[hi];
  const isDay = (fc.current?.is_day ?? fc.hourly.is_day[hi]) !== 0;
  body.dataset.sky = skyTheme(describeCode(code).icon, isDay);
  document.title = `${Math.round(fc.current?.temperature_2m ?? 0)}° · WeatherWatch`;
  if (mapApi && moved) mapApi.setPlace(state.place);
}

function skeleton() {
  return `<section class="hero card-glass skel"><div class="sk sk-a"></div><div class="sk sk-b"></div><div class="sk sk-c"></div></section>
    <section class="card skel"><div class="sk sk-row"></div></section><div class="tiles">${'<section class="tile skel"><div class="sk sk-c"></div></section>'.repeat(4)}</div>`;
}

function renderWelcome(errorMsg = '') {
  body.dataset.sky = 'clear';
  mainEl.innerHTML = `
    <section class="welcome card-glass">
      <div class="welcome-mark">${glyph('shield', 40)}</div>
      <h1>WeatherWatch</h1>
      <p>Accurate local weather that keeps your location private.</p>
      <ul class="welcome-list">
        <li>Your exact GPS position <strong>never leaves this phone</strong>.</li>
        <li>Forecasts are requested for a ~3 km area around you, not your address. You can change this in Settings.</li>
        <li>No account, no ads, no tracking, no analytics.</li>
      </ul>
      ${errorMsg ? `<p class="warn-text">${esc(errorMsg)}</p>` : ''}
      <button class="btn primary" data-action="use-location">${glyph('locate', 18)} Use my location</button>
      <button class="btn" data-action="places">${glyph('search', 18)} Search for a place</button>
    </section>`;
}

// ---------------------------------------------------------------------------
// Tabs and layout

function setView(view) {
  body.dataset.view = view;
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === view)));
  if (view === 'map' || isSplit()) ensureMap();
  if (mapApi) mapApi.show();
}

async function ensureMap() {
  if (mapApi) return mapApi;
  const { createMap } = await import('./map-view.js');
  mapApi = createMap($('#map-root'), {
    store,
    getPrecise: () => getPrecise({ fresh: true }),
    onOpenPlace: ({ lat, lon }) => {
      store.set({ active: 'temp', tempPlace: { id: 'temp', name: `Map point ${lat.toFixed(2)}, ${lon.toFixed(2)}`, region: '', lat, lon } });
      current = null;
      if (!isSplit()) setView('main');
      load();
    },
  });
  if (precise && store.get().active === 'here') mapApi.setHere(precise);
  const p = activePlace();
  if (p) mapApi.setPlace(p);
  return mapApi;
}

splitQuery.addEventListener('change', () => {
  body.classList.toggle('split', isSplit());
  if (isSplit()) ensureMap();
  else body.classList.remove('map-full');
  if (mapApi) mapApi.show();
});

// ---------------------------------------------------------------------------
// Sheets: places and settings

const sheetEl = $('#sheet');
const sheetBody = $('#sheet-body');
const scrim = $('#scrim');

function openSheet(html, title) {
  $('#sheet-title').textContent = title;
  sheetBody.innerHTML = html;
  sheetEl.hidden = false;
  scrim.hidden = false;
  requestAnimationFrame(() => body.classList.add('sheet-open'));
}

function closeSheet() {
  body.classList.remove('sheet-open');
  setTimeout(() => {
    sheetEl.hidden = true;
    scrim.hidden = true;
  }, 220);
}

function placesHtml() {
  const s = store.get();
  const temp = s.active === 'temp' && s.tempPlace;
  const item = (id, icon, name, sub, active, removable) => `
    <li class="place${active ? ' active' : ''}">
      <button class="place-pick" data-pick="${esc(id)}">${glyph(icon, 18)}<span><strong>${esc(name)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</span></button>
      ${removable ? `<button class="icon-btn" data-remove="${esc(id)}" aria-label="Remove ${esc(name)}">${glyph('trash', 18)}</button>` : ''}
    </li>`;
  return `
    <form class="search" id="place-search" role="search">
      ${glyph('search', 18)}
      <input type="search" name="q" placeholder="Search city or place" autocomplete="off" enterkeyhint="search" aria-label="Search for a place">
    </form>
    <ul class="results" id="results"></ul>
    <ul class="places">
      ${item('here', 'locate', 'My location', 'Uses GPS on this phone, shared only as an area', s.active === 'here', false)}
      ${temp ? item('temp', 'pin', s.tempPlace.name, 'From the map', true, false) : ''}
      ${s.places.map((p) => item(p.id, 'star', p.name, p.region, s.active === p.id, true)).join('')}
    </ul>
    ${temp ? '<button class="btn" data-action="save-temp">Save this place</button>' : ''}
    <p class="muted small">Searching sends only the text you type to Open-Meteo’s place search, never your location.</p>`;
}

function settingsHtml() {
  const s = store.get();
  const radios = (name, opts, val) => Object.entries(opts).map(([k, v]) => `<label class="seg"><input type="radio" name="${name}" value="${k}"${k === val ? ' checked' : ''}><span>${esc(v)}</span></label>`).join('');
  return `
    <form id="settings" class="settings">
      <fieldset><legend>Temperature</legend><div class="segs">${radios('temp', UNIT_OPTIONS.temp, s.units.temp)}</div></fieldset>
      <fieldset><legend>Wind speed</legend><div class="segs">${radios('wind', UNIT_OPTIONS.wind, s.units.wind)}</div></fieldset>
      <fieldset><legend>Pressure</legend><div class="segs">${radios('pressure', UNIT_OPTIONS.pressure, s.units.pressure)}</div></fieldset>
      <fieldset><legend>Distance & rain</legend><div class="segs">${radios('distance', UNIT_OPTIONS.distance, s.units.distance)}</div></fieldset>
      <fieldset><legend>Location privacy</legend>
        ${Object.entries(PRECISION).map(([k, p]) => `<label class="row"><input type="radio" name="precision" value="${k}"${k === s.precision ? ' checked' : ''}><span><strong>${p.label}</strong><small>${p.note}</small></span></label>`).join('')}
      </fieldset>
      <fieldset><legend>Forecast model</legend>
        <select name="model" aria-label="Forecast model">${Object.entries(MODELS).map(([k, v]) => `<option value="${k}"${k === s.model ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <small class="muted">“Best available” picks the most accurate model for your area, such as HRRR (3 km) in the US.</small>
      </fieldset>
      <fieldset><legend>Extras</legend>
        <label class="row"><input type="checkbox" name="alerts"${s.alerts ? ' checked' : ''}><span><strong>Severe weather alerts</strong><small>US only. Asks the National Weather Service using the same fuzzed area.</small></span></label>
        <label class="row"><input type="checkbox" name="airQuality"${s.airQuality ? ' checked' : ''}><span><strong>Air quality</strong><small>From Open-Meteo, same fuzzed area.</small></span></label>
      </fieldset>
    </form>
    <section class="privacy">
      <h3>${glyph('shield', 18)} Your privacy</h3>
      <ul>
        <li>Your exact location is used only on this phone, to snap to an area and draw your dot on the map. It is never stored or sent.</li>
        <li>The app only talks to: Open-Meteo (forecasts, air quality, place search), the US National Weather Service (alerts), RainViewer and NOAA (radar), and CARTO / Esri (map images). The app blocks every other server.</li>
        <li>No accounts, cookies, ads, trackers or analytics. Requests carry no referrer.</li>
        <li>Map layers load for the area you are viewing, like any map.</li>
      </ul>
      <button class="btn danger" data-action="wipe">${glyph('trash', 18)} Erase all saved data</button>
    </section>
    <p class="muted small center">WeatherWatch · <a href="https://open-meteo.com/" target="_blank" rel="noreferrer noopener">Weather data by Open-Meteo.com</a> (CC BY 4.0)</p>`;
}

let searchTimer = null;
sheetBody.addEventListener('input', (e) => {
  if (e.target.name !== 'q') return;
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  const out = $('#results');
  if (q.length < 2) { out.innerHTML = ''; return; }
  searchTimer = setTimeout(async () => {
    try {
      const res = await searchPlaces(q);
      out.innerHTML = res.length
        ? res.map((r, i) => `<li><button class="place-pick" data-result="${i}">${glyph('pin', 18)}<span><strong>${esc(r.name)}</strong><small>${esc(r.region)}</small></span></button></li>`).join('')
        : '<li class="muted small">No places found.</li>';
      out._results = res;
    } catch {
      out.innerHTML = '<li class="muted small">Search is unavailable right now.</li>';
    }
  }, 350);
});

sheetBody.addEventListener('submit', (e) => e.preventDefault());

sheetBody.addEventListener('change', (e) => {
  const f = e.target.closest('#settings');
  if (!f) return;
  const s = store.get();
  const t = e.target;
  if (['temp', 'wind', 'pressure', 'distance'].includes(t.name)) {
    store.set({ units: { ...s.units, [t.name]: t.value } });
    if (current) show(current);
    if (mapApi) mapApi.refreshUnits();
    return;
  }
  if (t.name === 'precision') {
    // Re-snap from the in-memory fix if we have one; otherwise wait for the next GPS fix.
    const patch = { precision: t.value };
    if (precise) patch.lastHere = fuzz(precise.lat, precise.lon, t.value);
    store.set(patch);
  } else if (t.name === 'model') store.set({ model: t.value });
  else if (t.name === 'alerts' || t.name === 'airQuality') store.set({ [t.name]: t.checked });
  current = null;
  load();
});

document.addEventListener('click', async (e) => {
  const pick = e.target.closest('[data-pick]');
  if (pick) {
    store.set({ active: pick.dataset.pick });
    current = null;
    closeSheet();
    if (mapApi && pick.dataset.pick !== 'here') mapApi.setPlace(activePlace());
    load({ fresh: pick.dataset.pick === 'here' });
    return;
  }
  const result = e.target.closest('[data-result]');
  if (result) {
    const r = $('#results')._results[Number(result.dataset.result)];
    const s = store.get();
    const id = `p${Date.now().toString(36)}`;
    const exists = s.places.find((p) => Math.abs(p.lat - r.lat) < 0.01 && Math.abs(p.lon - r.lon) < 0.01);
    store.set({ places: exists ? s.places : [...s.places, { id, ...r }], active: exists ? exists.id : id });
    current = null;
    closeSheet();
    if (mapApi) mapApi.setPlace(r);
    load();
    return;
  }
  const rm = e.target.closest('[data-remove]');
  if (rm) {
    const s = store.get();
    store.set({ places: s.places.filter((p) => p.id !== rm.dataset.remove), active: s.active === rm.dataset.remove ? 'here' : s.active });
    sheetBody.innerHTML = placesHtml();
    if (s.active === rm.dataset.remove) { current = null; load(); }
    return;
  }
  const tab = e.target.closest('.tab');
  if (tab) { setView(tab.dataset.view); return; }

  const a = e.target.closest('[data-action]');
  if (!a) return;
  switch (a.dataset.action) {
    case 'places': openSheet(placesHtml(), 'Places'); break;
    case 'settings': openSheet(settingsHtml(), 'Settings'); break;
    case 'close-sheet': closeSheet(); break;
    case 'refresh': load({ fresh: true }); break;
    case 'retry': load({ fresh: true }); break;
    case 'use-location': store.set({ active: 'here' }); load({ fresh: true }); break;
    case 'save-temp': {
      const s = store.get();
      const id = `p${Date.now().toString(36)}`;
      store.set({ places: [...s.places, { ...s.tempPlace, id }], active: id });
      sheetBody.innerHTML = placesHtml();
      break;
    }
    case 'wipe':
      if (confirm('Erase saved places, settings and cached weather from this phone?')) {
        store.wipe();
        precise = null;
        current = null;
        closeSheet();
        renderWelcome();
      }
      break;
    default:
  }
});

scrim.addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheetEl.hidden) closeSheet(); });

// ---------------------------------------------------------------------------
// Toast

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}

// ---------------------------------------------------------------------------
// Pull to refresh on the Main pane

(function pullToRefresh() {
  let startY = null;
  let pulled = 0;
  const ind = $('#ptr');
  mainPane.addEventListener('touchstart', (e) => {
    startY = mainPane.scrollTop <= 0 ? e.touches[0].clientY : null;
  }, { passive: true });
  mainPane.addEventListener('touchmove', (e) => {
    if (startY === null) return;
    pulled = Math.max(0, Math.min(120, e.touches[0].clientY - startY));
    ind.style.transform = `translateY(${pulled * 0.6}px) rotate(${pulled * 3}deg)`;
    ind.style.opacity = String(Math.min(1, pulled / 70));
  }, { passive: true });
  mainPane.addEventListener('touchend', () => {
    if (pulled > 80) load({ fresh: true });
    pulled = 0;
    startY = null;
    ind.style.transform = '';
    ind.style.opacity = '0';
  });
})();

// ---------------------------------------------------------------------------
// Keep it fresh

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastLoad > 10 * 60 * 1000 && activePlace()) {
    lastLoad = Date.now();
    load();
  }
});
setInterval(() => {
  if (document.visibilityState === 'visible' && activePlace()) {
    lastLoad = Date.now();
    load();
  }
}, 15 * 60 * 1000);
window.addEventListener('online', () => { if (current?.stale) load(); });

// ---------------------------------------------------------------------------
// Start

$('#hdr-actions').innerHTML = `
  <button class="icon-btn" data-action="refresh" aria-label="Refresh">${glyph('refresh')}</button>
  <button class="icon-btn" data-action="places" aria-label="Places">${glyph('pin')}</button>
  <button class="icon-btn" data-action="settings" aria-label="Settings">${glyph('gear')}</button>`;
$('#tab-main').insertAdjacentHTML('afterbegin', glyph('home', 24));
$('#tab-map').insertAdjacentHTML('afterbegin', glyph('map', 24));
$('#ptr').innerHTML = glyph('refresh', 22);

body.classList.toggle('split', isSplit());
setView('main');

if (store.get().active !== 'here' || store.get().lastHere) {
  load();
} else {
  renderWelcome();
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Exposed for automated tests only.
globalThis.__ww = { store, load, setView };
