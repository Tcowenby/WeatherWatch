# WeatherWatch

Private, accurate local weather for your iPhone Home Screen. It has two tabs: **Weather**, with everything about current conditions and the forecast, and **Map**, a pannable map with radar and weather overlays. On a wide screen (an unfolded phone or a tablet) both tabs show side by side.

## Privacy first

| What | How |
|---|---|
| **Your exact location never leaves the phone** | The app reads GPS on the device, then snaps it to a grid (about 3 km by default) before asking for a forecast. Weather models work on grids of about 1–13 km, so this costs almost no accuracy. You can choose 1 km, 3 km or 11 km in Settings. |
| **Nothing identifies you** | No account, no API keys, no cookies, no ads, no analytics. Every request is sent with no referrer and no credentials. |
| **No other servers** | A Content Security Policy in `index.html` makes the browser block every server except the weather and map services listed below, so even a bug can't send data elsewhere. The map library is bundled in the app, not loaded from a CDN. |
| **Stored only on your phone** | Settings, saved places and the last forecast stay in the phone's local storage. The exact GPS position is never stored. *Settings › Erase all saved data* wipes everything. |
| **Map** | Map images and overlays load for the area you are **looking at**, like any map app. Your blue dot is drawn on the phone. |

**Services the app talks to:**

| Service | What it's used for | What it receives |
|---|---|---|
| [Open-Meteo](https://open-meteo.com) | Forecast, air quality, place search, map weather layers | The fuzzed area, a search term, or the map area on screen |
| [National Weather Service](https://www.weather.gov/documentation/services-web-api) | Official severe weather alerts (US only, can be turned off) | The fuzzed area |
| [RainViewer](https://www.rainviewer.com/api.html) and [NOAA](https://opengeo.ncep.noaa.gov) | Radar images | The map area on screen |
| [CARTO](https://carto.com/basemaps) and Esri | Street and satellite map images | The map area on screen |

## What's on the Weather tab

- Current temperature, condition, today's high and low, feels-like temperature, and a one-line outlook for the next 12 hours
- Official weather alerts (US)
- **Next 2 hours:** when rain or snow starts and stops, in 15-minute steps
- Hourly forecast for 24 hours, with sunrise and sunset marked
- **Detail tiles:**
  - Wind: compass, speed, gusts, direction and Beaufort force
  - Humidity and dew point, with how it feels
  - UV index, with category and advice
  - Barometric pressure: gauge plus 3-hour trend (rising, steady or falling) and what it means
  - Feels like
  - Air quality (US AQI, PM2.5, ozone)
  - Visibility
  - Cloud cover
  - Precipitation totals
  - Sun position, sunrise and sunset, and daylight length
  - Moon phase
- 10-day forecast with temperature range bars
- Units: °F/°C, mph/km/h/m/s/knots, inHg/hPa/mmHg, and miles/km. They default to your region.
- Forecast model: *Best available* by default, which uses the high-resolution model for your area (for example NOAA HRRR at 3 km in the US). You can force NOAA GFS, ECMWF, ICON, GEM, UK Met Office, Météo-France or JMA.
- Saved places, and place search (only your typed text is sent)
- Pull down to refresh. Refreshes automatically every 15 minutes while open. The last forecast shows offline.

## What's on the Map tab

- Base maps: streets (light or dark, following the phone's appearance) or satellite
- **Overlays:**
  - Animated worldwide radar (past 2 hours), with play and scrub controls
  - High-resolution US radar (NOAA)
  - Wind arrows
  - Official alert areas (US)
- **Color layers:** temperature, precipitation, cloud cover, humidity or pressure, with value labels and a legend
- Tap anywhere for the weather at that spot, then **Full forecast here** to open it on the Weather tab
- Locate button shows your position (on the phone only)
- On a wide screen, the expand button makes the map fill the screen

## Layout: folded and unfolded

| Screen | Layout |
|---|---|
| Narrow (phone folded, any regular iPhone, portrait or landscape) | One tab at a time, with a bottom tab bar |
| Wide (700 px or more, phone unfolded, iPad) | Weather on the left, map on the right, no tab bar. Weather tiles go from 2 to 4 columns as space allows. |
| Foldables that report their fold (CSS Viewport Segments) | Each pane sits on its own side of the hinge |

The layout follows the actual screen size, so it adapts as you fold, unfold or rotate the phone, without a reload.

## Put it on your iPhone

1. Open the app's web address in **Safari** (see *Hosting* below).
2. Tap **Share**, then **Add to Home Screen**.
3. Open WeatherWatch from the Home Screen and tap **Use my location**. Choose **Allow While Using App**.

It opens full screen like a native app.

## Hosting (free, with GitHub Pages)

The workflow in `.github/workflows/deploy.yml` tests the app and publishes the `app/` folder to GitHub Pages on every push to `main`.

One-time setup:

1. *Settings › Pages › Build and deployment › Source:* choose **GitHub Actions**.
2. Push to `main`, or run the workflow from the *Actions* tab. The address will be `https://<your-username>.github.io/weatherwatch/`.

The repository can stay **private** on a paid GitHub plan (Pro, Team or Enterprise). On a free plan, Pages only works for public repositories. Either way, the published site can be opened by anyone with the link. It holds no personal data, because your location, places and settings live only on your phone.

## Development

```sh
npm test                    # unit tests: privacy rounding, units, weather logic
npm run serve               # local preview at http://localhost:8080
node test/browser-smoke.mjs # browser test with fake data (needs Playwright + Chromium)
npm run icons               # regenerate app icons (needs Python + Pillow)
```

There's no build step and no dependencies. It's plain HTML, CSS and JavaScript modules.

```
app/
  index.html          page shell + Content Security Policy
  styles.css          all styling, including the folded/unfolded layouts
  js/app.js           start-up, tabs, location, places, settings
  js/privacy.js       location fuzzing and private request options
  js/api.js           every network request in one place
  js/main-view.js     the Weather tab
  js/map-view.js      the Map tab
  js/wx.js            weather logic (conditions, trends, moon, etc.)
  js/units.js         unit conversion and formatting
  js/icons.js         weather icons (inline SVG)
  js/store.js         local storage
  sw.js               offline support
  vendor/leaflet/     map library (BSD-2-Clause)
```

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Map data © OpenStreetMap contributors, © CARTO. Radar © RainViewer and NOAA.
