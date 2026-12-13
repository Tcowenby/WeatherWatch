// Browser smoke test with mocked APIs. Run: node test/browser-smoke.mjs [outDir]
// Needs Playwright with Chromium. Starts a local server, opens the app at phone
// and unfolded sizes, checks for errors and saves screenshots.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { forecastFixture, airFixture, alertsFixture, gridFixture } from './fixtures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(ROOT, 'test', 'screenshots');
mkdirSync(OUT, { recursive: true });
const PORT = 8123;

function pngTile(r, g, b) {
  // 256x256 solid PNG, built by hand so the test needs no image library.
  const w = 256, h = 256;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const grid = x % 64 === 0 || y % 64 === 0 ? 14 : 0;
      raw[o] = r + grid; raw[o + 1] = g + grid; raw[o + 2] = b + grid;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const TILE = pngTile(38, 48, 64);
const EMPTY = pngTile(0, 0, 0);

const server = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));

const external = [];
async function mock(page) {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const url = new URL(route.request().url());
    external.push(url.hostname);
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (url.hostname === 'api.open-meteo.com') {
      const lat = url.searchParams.get('latitude');
      if (lat.includes(',')) return json(gridFixture(lat.split(',').map(Number), url.searchParams.get('longitude').split(',').map(Number)));
      if (!url.searchParams.get('hourly')) return json(gridFixture([Number(lat)], [Number(url.searchParams.get('longitude'))])[0]);
      return json(forecastFixture());
    }
    if (url.hostname === 'air-quality-api.open-meteo.com') return json(airFixture);
    if (url.hostname === 'api.weather.gov') return json(alertsFixture);
    if (url.hostname === 'geocoding-api.open-meteo.com') return json({ results: [{ name: 'Seattle', admin1: 'Washington', country: 'United States', latitude: 47.6, longitude: -122.33 }] });
    if (url.hostname === 'api.rainviewer.com') {
      const t = Math.floor(Date.now() / 600000) * 600;
      return json({ host: 'https://tilecache.rainviewer.com', radar: { past: [0, 1, 2, 3].map((i) => ({ time: t - (3 - i) * 600, path: `/v2/radar/${t - (3 - i) * 600}` })), nowcast: [] } });
    }
    if (url.hostname.endsWith('rainviewer.com') || url.hostname.includes('noaa')) return route.fulfill({ status: 200, contentType: 'image/png', body: EMPTY });
    return route.fulfill({ status: 200, contentType: 'image/png', body: TILE });
  });
}

const sizes = [
  { name: 'folded-portrait', width: 390, height: 844 },
  { name: 'folded-landscape', width: 844, height: 390 },
  { name: 'unfolded-portrait', width: 760, height: 980 },
  { name: 'unfolded-landscape', width: 1060, height: 780 },
];

const browser = await chromium.launch();
let failures = 0;
for (const s of sizes) {
  const ctx = await browser.newContext({
    viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    geolocation: { latitude: 37.774929, longitude: -122.419416, accuracy: 30 }, permissions: ['geolocation'], locale: 'en-US', timezoneId: 'America/Los_Angeles',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await mock(page);
  await page.goto(`http://localhost:${PORT}/`);
  await page.click('[data-action="use-location"]');
  await page.waitForSelector('.hero-temp');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${s.name}-main.png`) });
  await page.screenshot({ path: path.join(OUT, `${s.name}-main-full.png`), fullPage: false });

  // The forecast request must contain only the fuzzed area, never the exact GPS position.
  const sent = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.includes('open-meteo') || u.includes('weather.gov')));
  if (sent.some((u) => u.includes('37.7749') || u.includes('122.4194'))) { console.error('PRIVACY FAIL: exact position sent', sent); failures++; }

  const split = await page.evaluate(() => document.body.classList.contains('split'));
  if (!split) {
    await page.click('#tab-map');
  }
  await page.waitForSelector('.leaflet-container');
  // Turn on temperature color layer and wind arrows.
  await page.click('[data-m="layers"]');
  await page.check('input[name="field"][value="temp"]');
  await page.check('input[name="ov"][value="wind"]');
  await page.click('[data-m="close"]');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, `${s.name}-map.png`) });
  if (errors.length) { console.error(s.name, 'errors:', errors); failures++; }
  else console.log(`ok ${s.name} (split=${split})`);
  await ctx.close();
}

// Settings sheet on the folded size
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, geolocation: { latitude: 37.7749, longitude: -122.4194 }, permissions: ['geolocation'], locale: 'en-US' });
  const page = await ctx.newPage();
  await mock(page);
  await page.goto(`http://localhost:${PORT}/`);
  await page.click('[data-action="use-location"]');
  await page.waitForSelector('.hero-temp');
  await page.screenshot({ path: path.join(OUT, 'welcome-scrolled.png') });
  await page.evaluate(() => document.querySelector('#pane-main').scrollTo(0, 820));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, 'folded-portrait-tiles.png') });
  await page.click('.hdr [data-action="settings"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'folded-settings.png') });
  await page.click('[data-action="close-sheet"]');
  await page.waitForTimeout(300);
  await page.click('.hdr [data-action="places"]');
  await page.fill('input[name="q"]', 'Seattle');
  await page.waitForSelector('[data-result]');
  await page.click('[data-result="0"]');
  await page.waitForTimeout(500);
  const name = await page.textContent('.place-name');
  if (name.trim() !== 'Seattle') { console.error('place switch failed:', name); failures++; } else console.log('ok place search');
  await ctx.close();
}

await browser.close();
server.kill();
console.log('external hosts contacted (all mocked):', [...new Set(external)].join(', '));
console.log(failures ? `${failures} FAILURE(S)` : 'all browser checks passed');
process.exit(failures ? 1 : 0);
