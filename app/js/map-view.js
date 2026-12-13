// The Map tab: a pannable map with weather overlays. Uses Leaflet (bundled in
// /vendor, so no code is loaded from other servers).
//
// Privacy: map tiles and overlays are fetched for the area you are LOOKING at,
// like any map app. Your GPS position is only used to draw the blue dot, on
// the phone. It is not sent with any map request.

import { getGrid, getPoint, getRadarFrames, getAlertsForArea } from './api.js';
import { describeCode, compass } from './wx.js';
import { fmtTemp, fmtSpeed, fmtPressure, fmtPct, fmtPrecip } from './units.js';
import { tempColor, esc } from './main-view.js';
import { glyph, weatherIcon } from './icons.js';

const L = globalThis.L;

const BASES = {
  light: {
    label: 'Streets (light)',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>',
  },
  dark: {
    label: 'Streets (dark)',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>',
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    labels: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
  },
};

// Color layers, computed from a grid of forecast points over the visible map.
const FIELDS = {
  temp: { label: 'Temperature', key: 'temperature_2m' },
  precip: { label: 'Precipitation', key: 'precipitation' },
  clouds: { label: 'Cloud cover', key: 'cloud_cover' },
  humidity: { label: 'Humidity', key: 'relative_humidity_2m' },
  pressure: { label: 'Pressure', key: 'pressure_msl' },
};

const OVERLAYS = {
  radar: 'Radar, worldwide (animated)',
  nexrad: 'Radar, USA high-res (NOAA)',
  wind: 'Wind arrows',
  alerts: 'Weather alerts (USA)',
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function lerpColor(stops, v) {
  if (!isNum(v)) return [0, 0, 0, 0];
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [v0, a] = stops[i - 1], [v1, b] = stops[i];
      const f = (v - v0) / (v1 - v0);
      return a.map((x, k) => x + (b[k] - x) * f);
    }
  }
  return stops[stops.length - 1][1];
}

const SCALES = {
  temp: (c) => {
    const m = tempColor(c).match(/\d+/g).map(Number);
    return [...m, 200];
  },
  precip: (mm) => lerpColor([[0, [80, 160, 255, 0]], [0.1, [80, 170, 255, 120]], [1, [40, 110, 240, 190]], [4, [90, 60, 220, 220]], [10, [220, 50, 200, 235]]], mm),
  clouds: (p) => lerpColor([[0, [240, 244, 250, 0]], [30, [235, 240, 248, 70]], [70, [210, 218, 230, 150]], [100, [170, 180, 195, 200]]], p),
  humidity: (p) => lerpColor([[0, [190, 130, 60, 190]], [40, [230, 200, 90, 180]], [65, [90, 200, 150, 180]], [100, [40, 110, 230, 200]]], p),
  pressure: (p) => lerpColor([[980, [150, 70, 220, 200]], [1000, [80, 140, 240, 180]], [1013, [200, 210, 220, 120]], [1025, [250, 190, 80, 180]], [1040, [240, 90, 60, 200]]], p),
};

function legendHtml(field, u) {
  const grad = {
    temp: 'linear-gradient(90deg, rgb(145,90,220), rgb(90,120,245), rgb(80,190,250), rgb(90,220,170), rgb(250,220,90), rgb(250,140,60), rgb(230,60,60))',
    precip: 'linear-gradient(90deg, rgba(80,170,255,.2), rgb(40,110,240), rgb(90,60,220), rgb(220,50,200))',
    clouds: 'linear-gradient(90deg, rgba(235,240,248,.1), rgb(210,218,230), rgb(170,180,195))',
    humidity: 'linear-gradient(90deg, rgb(190,130,60), rgb(230,200,90), rgb(90,200,150), rgb(40,110,230))',
    pressure: 'linear-gradient(90deg, rgb(150,70,220), rgb(80,140,240), rgb(200,210,220), rgb(250,190,80), rgb(240,90,60))',
  }[field];
  const ends = {
    temp: [fmtTemp(-30, u, { unit: true }), fmtTemp(40, u, { unit: true })],
    precip: ['Light', 'Heavy'],
    clouds: ['Clear', 'Overcast'],
    humidity: ['Dry', 'Humid'],
    pressure: ['Low', 'High'],
  }[field];
  return `<div class="legend-title">${FIELDS[field].label}</div><div class="legend-bar" style="background:${grad}"></div><div class="legend-ends"><span>${ends[0]}</span><span>${ends[1]}</span></div>`;
}

function fieldLabel(field, d, u) {
  const c = d.current || {};
  switch (field) {
    case 'temp': return fmtTemp(c.temperature_2m, u);
    case 'precip': return c.precipitation > 0 ? fmtPrecip(c.precipitation, u).replace(' ', '') : '';
    case 'clouds': return fmtPct(c.cloud_cover);
    case 'humidity': return fmtPct(c.relative_humidity_2m);
    case 'pressure': return fmtPressure(c.pressure_msl, u, { unit: false });
    default: return '';
  }
}

export function createMap(root, { store, onOpenPlace, getPrecise }) {
  if (!L) {
    root.innerHTML = '<p class="map-error">The map could not load.</p>';
    return { show() {}, setPlace() {}, setHere() {}, refreshUnits() {} };
  }

  root.innerHTML = `
    <div class="map" id="map"></div>
    <div class="map-ui">
      <div class="map-btns">
        <button class="fab" data-m="layers" aria-label="Map layers">${glyph('layers')}</button>
        <button class="fab" data-m="locate" aria-label="Show my location">${glyph('locate')}</button>
        <button class="fab only-split" data-m="expand" aria-label="Enlarge map">${glyph('expand')}</button>
      </div>
      <div class="legend" hidden></div>
      <div class="radar-bar" hidden>
        <button class="fab small" data-m="play" aria-label="Play radar">${glyph('play', 18)}</button>
        <input type="range" min="0" max="0" value="0" aria-label="Radar time">
        <span class="radar-time"></span>
      </div>
      <div class="map-status" hidden></div>
      <div class="sheet layer-sheet" hidden role="dialog" aria-label="Map layers">
        <div class="sheet-head"><h2>Map layers</h2><button class="icon-btn" data-m="close" aria-label="Close">${glyph('close')}</button></div>
        <fieldset><legend>Base map</legend>
          <label><input type="radio" name="base" value="auto"> Automatic (light or dark)</label>
          ${Object.entries(BASES).map(([k, b]) => `<label><input type="radio" name="base" value="${k}"> ${b.label}</label>`).join('')}
        </fieldset>
        <fieldset><legend>Overlays</legend>
          ${Object.entries(OVERLAYS).map(([k, v]) => `<label><input type="checkbox" name="ov" value="${k}"> ${v}</label>`).join('')}
        </fieldset>
        <fieldset><legend>Color layer</legend>
          <label><input type="radio" name="field" value=""> None</label>
          ${Object.entries(FIELDS).map(([k, f]) => `<label><input type="radio" name="field" value="${k}"> ${f.label}</label>`).join('')}
        </fieldset>
        <p class="muted small">Tap anywhere on the map to see the weather there. Map layers load for the area you are viewing, not your location.</p>
      </div>
    </div>`;

  const el = root.querySelector('#map');
  const st = store.get();
  const map = L.map(el, {
    zoomControl: false,
    attributionControl: true,
    worldCopyJump: true,
    minZoom: 2,
    maxZoom: 18,
    tap: true,
  }).setView([st.lastHere ? st.lastHere.lat : 39.5, st.lastHere ? st.lastHere.lon : -98.35], st.lastHere ? 8 : 4);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

  const panes = { field: 350, radar: 360, wind: 420, labels: 430, alerts: 440, me: 640 };
  for (const [name, z] of Object.entries(panes)) {
    map.createPane(name);
    map.getPane(name).style.zIndex = String(z);
  }
  map.getPane('labels').style.pointerEvents = 'none';
  map.getPane('wind').style.pointerEvents = 'none';

  // --- Base map ---------------------------------------------------------
  let baseLayer = null;
  let baseLabels = null;
  const darkQuery = matchMedia('(prefers-color-scheme: dark)');

  function setBase(key) {
    const resolved = key === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : key;
    const b = BASES[resolved];
    if (baseLayer) map.removeLayer(baseLayer);
    if (baseLabels) map.removeLayer(baseLabels);
    baseLayer = L.tileLayer(b.url, { attribution: b.attribution, maxZoom: 19, subdomains: 'abcd', referrerPolicy: 'no-referrer', crossOrigin: false }).addTo(map);
    baseLabels = b.labels ? L.tileLayer(b.labels, { maxZoom: 19, subdomains: 'abcd', pane: 'labels' }).addTo(map) : null;
    root.classList.toggle('base-dark', resolved !== 'light');
  }
  darkQuery.addEventListener('change', () => {
    if (store.get().map.base === 'auto') setBase('auto');
  });

  // --- Radar (RainViewer, worldwide) --------------------------------------
  const radar = { frames: [], layers: [], idx: 0, timer: null, loadedAt: 0 };
  const radarBar = root.querySelector('.radar-bar');
  const radarRange = radarBar.querySelector('input');
  const radarTime = radarBar.querySelector('.radar-time');
  const playBtn = radarBar.querySelector('[data-m="play"]');

  async function radarOn() {
    radarBar.hidden = false;
    if (!radar.frames.length || Date.now() - radar.loadedAt > 10 * 60 * 1000) {
      try {
        const data = await getRadarFrames();
        radarOffLayers();
        const frames = [...(data.radar?.past || []), ...(data.radar?.nowcast || [])];
        radar.frames = frames.map((f) => ({ ...f, host: data.host }));
        radar.loadedAt = Date.now();
      } catch {
        status('Radar is unavailable right now.');
        radarBar.hidden = true;
        return;
      }
    }
    if (!radar.frames.length) return;
    radarRange.max = String(radar.frames.length - 1);
    const pastCount = radar.frames.filter((f) => f.time <= Date.now() / 1000).length;
    showFrame(Math.max(0, pastCount - 1));
  }

  function radarLayer(i) {
    if (!radar.layers[i]) {
      const f = radar.frames[i];
      radar.layers[i] = L.tileLayer(`${f.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
        pane: 'radar', opacity: 0, maxNativeZoom: 7, maxZoom: 19, attribution: 'Radar © <a href="https://www.rainviewer.com">RainViewer</a>',
      }).addTo(map);
    }
    return radar.layers[i];
  }

  function showFrame(i) {
    radar.idx = i;
    radarLayer(i).setOpacity(0.75);
    if (radar.frames[i + 1]) radarLayer(i + 1); // preload next
    radar.layers.forEach((l, k) => { if (l && k !== i) l.setOpacity(0); });
    radarRange.value = String(i);
    const f = radar.frames[i];
    const t = new Date(f.time * 1000);
    const mins = Math.round((f.time * 1000 - Date.now()) / 60000);
    radarTime.textContent = `${t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${mins > 5 ? ' (forecast)' : ''}`;
  }

  function radarOffLayers() {
    radar.layers.forEach((l) => l && map.removeLayer(l));
    radar.layers = [];
  }

  function radarOff() {
    stopPlay();
    radarOffLayers();
    radarBar.hidden = true;
  }

  function stopPlay() {
    clearInterval(radar.timer);
    radar.timer = null;
    playBtn.innerHTML = glyph('play', 18);
    playBtn.setAttribute('aria-label', 'Play radar');
  }

  playBtn.addEventListener('click', () => {
    if (radar.timer) return stopPlay();
    playBtn.innerHTML = glyph('pause', 18);
    playBtn.setAttribute('aria-label', 'Pause radar');
    radar.timer = setInterval(() => showFrame((radar.idx + 1) % radar.frames.length), 700);
  });
  radarRange.addEventListener('input', () => {
    stopPlay();
    showFrame(Number(radarRange.value));
  });

  // --- NOAA high-resolution US radar ----------------------------------------
  const nexrad = L.tileLayer.wms('https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows', {
    layers: 'conus_bref_qcd', format: 'image/png', transparent: true, version: '1.3.0', opacity: 0.7, pane: 'radar',
    attribution: 'US radar: NOAA/NWS',
  });

  // --- Alerts ----------------------------------------------------------------
  const SEV = { Extreme: '#b4002d', Severe: '#e8423f', Moderate: '#f59f00', Minor: '#ffd43b', Unknown: '#a0a8b8' };
  const alertsLayer = L.geoJSON(null, {
    pane: 'alerts',
    style: (f) => ({ color: SEV[f.properties.severity] || SEV.Unknown, weight: 2, fillOpacity: 0.18 }),
    onEachFeature: (f, layer) => layer.bindPopup(`<strong>${esc(f.properties.event)}</strong><br>${esc(f.properties.headline || '')}`),
  });
  let alertsLoaded = 0;
  async function alertsOn() {
    alertsLayer.addTo(map);
    if (Date.now() - alertsLoaded < 5 * 60 * 1000) return;
    status('Loading alerts…', 0);
    try {
      const b = map.getBounds();
      const feats = await getAlertsForArea({ south: b.getSouth() - 10, north: b.getNorth() + 10, west: b.getWest() - 15, east: b.getEast() + 15 });
      alertsLayer.clearLayers();
      alertsLayer.addData(feats);
      alertsLoaded = Date.now();
      status(feats.length ? '' : 'No active alerts in this area.');
    } catch {
      status('Alerts are unavailable right now.');
    }
  }

  // --- Grid layers (color field, labels, wind arrows) ---------------------------
  const fieldGroup = L.layerGroup().addTo(map);
  const labelGroup = L.layerGroup().addTo(map);
  const windGroup = L.layerGroup().addTo(map);
  const legend = root.querySelector('.legend');
  let gridCache = { key: '', data: null, g: null };
  let gridTimer = null;
  let gridSeq = 0;

  function gridSpec() {
    const size = map.getSize();
    const cols = Math.max(5, Math.min(9, Math.round(size.x / 70)));
    const rows = Math.max(5, Math.min(11, Math.round((cols * size.y) / size.x)));
    const b = map.getBounds().pad(0.08);
    const s = Math.max(-85, b.getSouth()), n = Math.min(85, b.getNorth());
    let w = b.getWest(), e = b.getEast();
    if (e - w > 360) { w = -180; e = 180; }
    return { cols, rows, s, n, w, e };
  }

  async function updateGrid() {
    const st2 = store.get();
    const field = st2.map.field || '';
    const wind = st2.map.overlays.includes('wind');
    fieldGroup.clearLayers();
    labelGroup.clearLayers();
    windGroup.clearLayers();
    legend.hidden = !field;
    if (field) legend.innerHTML = legendHtml(field, st2.units);
    if (!field && !wind) return;

    const g = gridSpec();
    const key = [g.cols, g.rows, g.s, g.n, g.w, g.e].map((v) => (typeof v === 'number' ? v.toFixed(2) : v)).join('|') + st2.model;
    let data = gridCache.key === key ? gridCache.data : null;
    if (!data) {
      const points = [];
      for (let r = 0; r < g.rows; r++) {
        for (let c = 0; c < g.cols; c++) {
          const lat = g.n - ((r + 0.5) / g.rows) * (g.n - g.s);
          let lon = g.w + ((c + 0.5) / g.cols) * (g.e - g.w);
          lon = ((((lon + 180) % 360) + 360) % 360) - 180;
          points.push({ lat, lon });
        }
      }
      const seq = ++gridSeq;
      status('Loading weather layer…', 0);
      try {
        data = await getGrid(points, st2.model);
      } catch (err) {
        status(err.status === 429 ? 'Too many map requests. Try again in a minute.' : 'Weather layer unavailable right now.');
        return;
      }
      if (seq !== gridSeq) return; // a newer request superseded this one
      gridCache = { key, data, g };
      status('');
    }
    drawGrid(data, g, field, wind, st2.units);
  }

  function drawGrid(data, g, field, wind, u) {
    fieldGroup.clearLayers();
    labelGroup.clearLayers();
    windGroup.clearLayers();
    const bounds = L.latLngBounds([g.s, g.w], [g.n, g.e]);
    if (field) {
      const canvas = document.createElement('canvas');
      canvas.width = g.cols;
      canvas.height = g.rows;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(g.cols, g.rows);
      data.forEach((d, i) => {
        const [r, gg, b, a] = SCALES[field](d.current ? d.current[FIELDS[field].key] : null);
        img.data.set([r, gg, b, a], i * 4);
      });
      ctx.putImageData(img, 0, 0);
      // The browser smooths the tiny image as it scales it up, which blends the grid into a field.
      L.imageOverlay(canvas.toDataURL(), bounds, { pane: 'field', opacity: 0.8, className: 'field-img', interactive: false }).addTo(fieldGroup);
    }
    data.forEach((d, i) => {
      const r = Math.floor(i / g.cols), c = i % g.cols;
      const lat = g.n - ((r + 0.5) / g.rows) * (g.n - g.s);
      const lon = g.w + ((c + 0.5) / g.cols) * (g.e - g.w);
      if (field) {
        const text = fieldLabel(field, d, u);
        if (text) {
          L.marker([lat, lon], { pane: 'labels', interactive: false, keyboard: false, icon: L.divIcon({ className: 'grid-label', html: `<span>${esc(text)}</span>`, iconSize: [44, 20] }) }).addTo(labelGroup);
        }
      }
      if (wind && d.current && isNum(d.current.wind_direction_10m)) {
        const sp = d.current.wind_speed_10m;
        const rot = (d.current.wind_direction_10m + 180) % 360;
        const color = sp < 10 ? '#7fd1ff' : sp < 25 ? '#5ee1a5' : sp < 40 ? '#ffd43b' : sp < 60 ? '#ff922b' : '#ff4d4f';
        const offset = field ? 16 : 0;
        L.marker([lat, lon], {
          pane: 'wind', interactive: false, keyboard: false,
          icon: L.divIcon({
            className: 'wind-arrow',
            html: `<div style="transform:translateY(${offset}px)"><svg viewBox="0 0 24 24" width="26" height="26" style="transform:rotate(${rot}deg)"><path d="M12 2l6 10h-4v10h-4V12H6z" fill="${color}" stroke="rgba(0,0,0,.55)" stroke-width="1"/></svg><b>${esc(fmtSpeed(sp, u, { unit: false }))}</b></div>`,
            iconSize: [40, 40],
          }),
        }).addTo(windGroup);
      }
    });
  }

  function scheduleGrid() {
    clearTimeout(gridTimer);
    gridTimer = setTimeout(updateGrid, 600);
  }
  map.on('moveend zoomend', () => {
    const s = store.get();
    if (s.map.field || s.map.overlays.includes('wind')) scheduleGrid();
  });

  // --- Tap for point weather ------------------------------------------------
  map.on('click', async (e) => {
    const { lat, lng } = e.latlng.wrap();
    const popup = L.popup({ className: 'pt-popup', maxWidth: 260 }).setLatLng(e.latlng).setContent('<div class="pt">Loading…</div>').openOn(map);
    try {
      const d = await getPoint({ lat, lon: lng }, store.get().model);
      const u = store.get().units;
      const c = d.current;
      const w = describeCode(c.weather_code);
      popup.setContent(`
        <div class="pt">
          <div class="pt-top">${weatherIcon(w.icon, c.is_day !== 0, { size: 40, title: w.label })}<div><div class="pt-temp">${fmtTemp(c.temperature_2m, u)}</div><div>${esc(w.label)}</div></div></div>
          <div class="pt-grid">
            <span>Wind</span><span>${fmtSpeed(c.wind_speed_10m, u)} ${compass(c.wind_direction_10m)}</span>
            <span>Gusts</span><span>${fmtSpeed(c.wind_gusts_10m, u)}</span>
            <span>Humidity</span><span>${fmtPct(c.relative_humidity_2m)}</span>
            <span>Pressure</span><span>${fmtPressure(c.pressure_msl, u)}</span>
            <span>Clouds</span><span>${fmtPct(c.cloud_cover)}</span>
          </div>
          <button class="pt-btn" type="button">Full forecast here</button>
        </div>`);
      const btn = popup.getElement() && popup.getElement().querySelector('.pt-btn');
      if (btn) btn.addEventListener('click', () => { map.closePopup(); onOpenPlace({ lat, lon: lng }); });
    } catch {
      popup.setContent('<div class="pt">Could not load the weather here.</div>');
    }
  });

  // --- Your location (drawn locally only) -------------------------------------------
  let hereMarker = null;
  let hereRing = null;
  function setHere(pos) {
    if (!pos) return;
    const ll = [pos.lat, pos.lon];
    if (!hereMarker) {
      hereRing = L.circle(ll, { pane: 'me', radius: pos.accuracy || 50, color: '#3b82f6', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map);
      hereMarker = L.circleMarker(ll, { pane: 'me', radius: 7, color: '#fff', weight: 3, fillColor: '#3b82f6', fillOpacity: 1, interactive: false }).addTo(map);
    } else {
      hereMarker.setLatLng(ll);
      hereRing.setLatLng(ll).setRadius(pos.accuracy || 50);
    }
  }

  // --- Status line -----------------------------------------------------------
  const statusEl = root.querySelector('.map-status');
  let statusTimer = null;
  function status(msg, ms = 3500) {
    clearTimeout(statusTimer);
    statusEl.textContent = msg;
    statusEl.hidden = !msg;
    if (msg && ms) statusTimer = setTimeout(() => { statusEl.hidden = true; }, ms);
  }

  // --- Layer sheet ------------------------------------------------------------
  const sheet = root.querySelector('.layer-sheet');
  function syncSheet() {
    const m = store.get().map;
    sheet.querySelectorAll('input[name="base"]').forEach((i) => { i.checked = i.value === m.base; });
    sheet.querySelectorAll('input[name="ov"]').forEach((i) => { i.checked = m.overlays.includes(i.value); });
    sheet.querySelectorAll('input[name="field"]').forEach((i) => { i.checked = i.value === (m.field || ''); });
  }

  function applyOverlays(prev = []) {
    const m = store.get().map;
    const on = (k) => m.overlays.includes(k);
    const was = (k) => prev.includes(k);
    if (on('radar') && !was('radar')) radarOn();
    if (!on('radar') && was('radar')) radarOff();
    if (on('nexrad') && !map.hasLayer(nexrad)) nexrad.addTo(map);
    if (!on('nexrad') && map.hasLayer(nexrad)) map.removeLayer(nexrad);
    if (on('alerts') && !was('alerts')) alertsOn();
    if (!on('alerts') && map.hasLayer(alertsLayer)) map.removeLayer(alertsLayer);
    updateGrid();
  }

  sheet.addEventListener('change', (e) => {
    const t = e.target;
    const m = { ...store.get().map };
    const prev = [...m.overlays];
    if (t.name === 'base') {
      m.base = t.value;
      store.set({ map: m });
      setBase(t.value);
      return;
    }
    if (t.name === 'ov') {
      m.overlays = t.checked ? [...new Set([...m.overlays, t.value])] : m.overlays.filter((x) => x !== t.value);
    }
    if (t.name === 'field') m.field = t.value;
    store.set({ map: m });
    applyOverlays(prev);
  });

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    const act = b.dataset.m;
    if (act === 'layers') { syncSheet(); sheet.hidden = !sheet.hidden; }
    if (act === 'close') sheet.hidden = true;
    if (act === 'expand') document.body.classList.toggle('map-full');
    if (act === 'locate') {
      status('Finding you…', 0);
      try {
        const pos = await getPrecise();
        setHere(pos);
        map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 10));
        status('');
      } catch (err) {
        status(err.message || 'Location unavailable.');
      }
    }
  });

  // --- Init -------------------------------------------------------------------
  setBase(st.map.base || 'auto');
  applyOverlays([]);

  const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }));
  ro.observe(el);

  return {
    map,
    show() {
      requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    },
    setPlace({ lat, lon }, zoom) {
      map.setView([lat, lon], zoom || Math.max(map.getZoom(), 8));
    },
    setHere,
    refreshUnits() {
      updateGrid(); // redraws from the cached grid, no new request
    },
  };
}
