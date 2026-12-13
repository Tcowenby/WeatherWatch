// Weather icons drawn as inline SVG, so no image requests leave the app.

const SUN_C = '#FFC53D';
const MOON_C = '#E8ECF8';
const CLOUD_C = '#E9EEF6';
const CLOUD_DARK = '#9AA6B8';
const RAIN_C = '#4DA3FF';
const SNOW_C = '#FFFFFF';
const BOLT_C = '#FFD43B';

function sun(cx, cy, r) {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const x1 = cx + Math.cos(a) * (r + 4), y1 = cy + Math.sin(a) * (r + 4);
    const x2 = cx + Math.cos(a) * (r + 9), y2 = cy + Math.sin(a) * (r + 9);
    rays += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }
  return `<g stroke="${SUN_C}" stroke-width="3.2" stroke-linecap="round">${rays}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="${SUN_C}"/>`;
}

function moon(cx, cy, r) {
  // Crescent: a circle with a bite taken out.
  return `<path fill="${MOON_C}" d="M${cx + r * 0.35} ${cy - r} A${r} ${r} 0 1 0 ${cx + r} ${cy + r * 0.45} A${r * 0.8} ${r * 0.8} 0 0 1 ${cx + r * 0.35} ${cy - r}z"/>`;
}

function cloud(dx = 0, dy = 0, s = 1, fill = CLOUD_C) {
  return `<path transform="translate(${dx} ${dy}) scale(${s})" fill="${fill}" d="M47 46H19a10 10 0 0 1-1.4-19.9A14.5 14.5 0 0 1 45.6 23 11.5 11.5 0 0 1 47 46z"/>`;
}

function drops(n, color = RAIN_C, len = 7) {
  const xs = n === 2 ? [26, 38] : [22, 32, 42];
  return xs.map((x) => `<line x1="${x}" y1="51" x2="${x - 3}" y2="${51 + len}" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/>`).join('');
}

function flakes() {
  return [22, 32, 42].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 58 : 53}" r="2.6" fill="${SNOW_C}" stroke="#B8C7DB" stroke-width="0.8"/>`).join('');
}

const BOLT = `<path fill="${BOLT_C}" d="M33 44l-7 11h6l-3 9 10-13h-6l4-7z"/>`;

export function weatherIcon(kind, isDay = true, { size = 48, title = '' } = {}) {
  let body;
  const celestial = isDay ? sun(22, 22, 9) : moon(22, 22, 10);
  switch (kind) {
    case 'clear':
      body = isDay ? sun(32, 32, 12) : moon(32, 32, 15);
      break;
    case 'partly':
      body = celestial + cloud(4, 6, 0.95);
      break;
    case 'cloudy':
      body = cloud(-8, -6, 0.85, CLOUD_DARK) + cloud(2, 4, 0.95);
      break;
    case 'fog':
      body = cloud(0, -6, 0.9, CLOUD_DARK) + [44, 51, 58].map((y, i) => `<line x1="${12 + i * 3}" y1="${y}" x2="${52 - i * 2}" y2="${y}" stroke="${CLOUD_C}" stroke-width="3.2" stroke-linecap="round"/>`).join('');
      break;
    case 'drizzle':
      body = cloud(0, -6, 1) + drops(2, RAIN_C, 4);
      break;
    case 'rain':
      body = cloud(0, -6, 1) + drops(3);
      break;
    case 'freezing':
      body = cloud(0, -6, 1) + drops(2, '#8FD3FF', 5) + `<circle cx="32" cy="57" r="2.6" fill="${SNOW_C}" stroke="#B8C7DB" stroke-width="0.8"/>`;
      break;
    case 'snow':
      body = cloud(0, -6, 1) + flakes();
      break;
    case 'thunder':
      body = cloud(0, -8, 1, CLOUD_DARK) + BOLT;
      break;
    default:
      body = cloud(0, 0, 1);
  }
  const label = title ? `<title>${title}</title>` : '';
  return `<svg class="wx-icon" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${title}">${label}${body}</svg>`;
}

// UI glyphs (stroke icons that inherit currentColor).
const G = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  locate: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M7 5l12 7-12 7z" fill="currentColor"/>',
  pause: '<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
};

export function glyph(name, size = 22) {
  return `<svg class="glyph" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[name] || ''}</svg>`;
}
