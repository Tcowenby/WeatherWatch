// Realistic fake API responses for browser tests (no network needed).
export function forecastFixture(now = Math.floor(Date.now() / 1000), { lat = 37.775, lon = -122.425 } = {}) {
  const hour0 = Math.floor(now / 3600) * 3600 - 24 * 3600;
  const n = 24 * 11;
  const hourly = { time: [] };
  const keys = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'dew_point_2m', 'precipitation_probability', 'precipitation', 'weather_code', 'pressure_msl', 'cloud_cover', 'visibility', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'uv_index', 'is_day'];
  keys.forEach((k) => (hourly[k] = []));
  for (let i = 0; i < n; i++) {
    const t = hour0 + i * 3600;
    const h = new Date(t * 1000).getUTCHours() - 8; // local-ish hour
    const diurnal = Math.sin(((h - 9) / 24) * 2 * Math.PI);
    const day = h >= 7 && h <= 17 ? 1 : 0;
    hourly.time.push(t);
    hourly.temperature_2m.push(+(14 + 6 * diurnal + Math.sin(i / 30) * 2).toFixed(1));
    hourly.apparent_temperature.push(+(12 + 6 * diurnal).toFixed(1));
    hourly.relative_humidity_2m.push(Math.round(70 - 15 * diurnal));
    hourly.dew_point_2m.push(9.2);
    const wet = i > 30 && i < 36;
    hourly.precipitation_probability.push(wet ? 70 : Math.round(10 + 10 * Math.sin(i / 7) ** 2));
    hourly.precipitation.push(wet ? 1.2 : 0);
    hourly.weather_code.push(wet ? 63 : [0, 1, 2, 3, 2][i % 5]);
    hourly.pressure_msl.push(+(1016 - i * 0.12).toFixed(1));
    hourly.cloud_cover.push(wet ? 100 : 40);
    hourly.visibility.push(24000);
    hourly.wind_speed_10m.push(18 + (i % 6));
    hourly.wind_direction_10m.push(290);
    hourly.wind_gusts_10m.push(34);
    hourly.uv_index.push(day ? +(6 * Math.max(0, diurnal)).toFixed(1) : 0);
    hourly.is_day.push(day);
  }
  const d0 = Math.floor(now / 86400) * 86400 - 86400 + 8 * 3600;
  const daily = { time: [] };
  ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'apparent_temperature_max', 'apparent_temperature_min', 'sunrise', 'sunset', 'daylight_duration', 'uv_index_max', 'precipitation_sum', 'precipitation_probability_max', 'wind_speed_10m_max', 'wind_gusts_10m_max', 'wind_direction_10m_dominant'].forEach((k) => (daily[k] = []));
  for (let i = 0; i < 11; i++) {
    const t = d0 + i * 86400;
    daily.time.push(t);
    daily.weather_code.push([2, 3, 63, 61, 0, 1, 2, 80, 95, 3, 0][i]);
    daily.temperature_2m_max.push(18 + (i % 4) * 2);
    daily.temperature_2m_min.push(8 + (i % 3));
    daily.apparent_temperature_max.push(17);
    daily.apparent_temperature_min.push(6);
    daily.sunrise.push(t + 7 * 3600 + 1200);
    daily.sunset.push(t + 17 * 3600 - 600);
    daily.daylight_duration.push(34800);
    daily.uv_index_max.push(5.2);
    daily.precipitation_sum.push([0, 0.4, 6.2, 3.1, 0, 0, 0, 2, 12, 0, 0][i]);
    daily.precipitation_probability_max.push([5, 20, 80, 60, 0, 5, 10, 45, 90, 15, 0][i]);
    daily.wind_speed_10m_max.push(25);
    daily.wind_gusts_10m_max.push(45);
    daily.wind_direction_10m_dominant.push(280);
  }
  const m0 = Math.floor(now / 900) * 900;
  const minutely_15 = { time: [], precipitation: [] };
  for (let i = 0; i < 24; i++) {
    minutely_15.time.push(m0 + i * 900);
    minutely_15.precipitation.push(i >= 3 && i <= 6 ? [0.1, 0.35, 0.6, 0.2][i - 3] : 0);
  }
  const hi = 24;
  return {
    latitude: lat, longitude: lon, elevation: 16, timezone: 'America/Los_Angeles', utc_offset_seconds: -28800,
    current: {
      time: now, temperature_2m: 15.3, relative_humidity_2m: 64, apparent_temperature: 13.1, is_day: 1, precipitation: 0,
      weather_code: 2, cloud_cover: 42, pressure_msl: 1013.4, surface_pressure: 1011.2, wind_speed_10m: 21.6,
      wind_direction_10m: 292, wind_gusts_10m: 38.2, dew_point_2m: 8.6, visibility: 24140, uv_index: 4.3,
    },
    hourly, daily, minutely_15, _hi: hi,
  };
}

export const airFixture = { current: { us_aqi: 38, european_aqi: 22, pm2_5: 6.1, pm10: 11, ozone: 61, nitrogen_dioxide: 9 } };

export const alertsFixture = {
  features: [{
    id: 'x1',
    properties: {
      event: 'Wind Advisory', severity: 'Moderate', urgency: 'Expected', headline: 'Wind Advisory issued for coastal areas',
      description: 'West winds 25 to 35 mph with gusts up to 50 mph expected.\n\nGusty winds could blow around unsecured objects.',
      instruction: 'Use extra caution when driving, especially in high-profile vehicles.',
      ends: new Date(Date.now() + 8 * 3600e3).toISOString(), areaDesc: 'San Francisco', senderName: 'NWS San Francisco Bay Area',
    },
    geometry: null,
  }],
};

export function gridFixture(lats, lons) {
  return lats.map((la, i) => {
    const lo = lons[i];
    return {
      latitude: la, longitude: lo,
      current: {
        temperature_2m: 12 + (la - 37) * -4 + Math.sin(lo) * 3, relative_humidity_2m: 60 + Math.round(Math.sin(la * 3) * 25),
        precipitation: Math.max(0, Math.sin(la * 4 + lo * 3) * 2), cloud_cover: Math.round(50 + 50 * Math.sin(lo * 2)),
        pressure_msl: 1010 + (la - 37) * 3, wind_speed_10m: 15 + Math.abs(Math.sin(la + lo)) * 30, wind_direction_10m: 280 + Math.sin(la) * 40,
        wind_gusts_10m: 40, weather_code: 2, is_day: 1,
      },
    };
  });
}
