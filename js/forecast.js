/**
 * Open-Meteo napoved za Koper
 * https://open-meteo.com – brez API ključa, CORS-friendly
 */

import { computeFwiSeries } from './fwi.js';

const LAT = 45.469639; // IKOPER43 (WU)
const LON = 13.971358; // IKOPER43 (WU)
/** IKOPER43 Rakitovec – višina 547 m (enako kot višina točke v Open-Meteo) */
const STATION_ELEV_M = 547;

const WMO_ICONS = {
  0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️',
  45: '🌫️', 48: '🌫️',
  51: '🌦️', 53: '🌦️', 55: '🌧️',
  61: '🌧️', 63: '🌧️', 65: '🌧️',
  71: '🌨️', 73: '🌨️', 75: '❄️',
  80: '🌦️', 81: '🌧️', 82: '⛈️',
  95: '⛈️', 96: '⛈️', 99: '⛈️',
};

const WMO_LABELS = {
  0: 'Jasno', 1: 'Pretežno jasno', 2: 'Delno oblačno', 3: 'Oblačno',
  45: 'Megla', 48: 'Ivje',
  51: 'Rahel dež', 53: 'Zmerni dež', 55: 'Močan dež',
  61: 'Rahel dež', 63: 'Zmerni dež', 65: 'Močan dež',
  71: 'Rahel sneg', 73: 'Zmerni sneg', 75: 'Močan sneg',
  80: 'Plohe', 81: 'Močne plohe', 82: 'Nevihte s plohami',
  95: 'Nevihta', 96: 'Nevihta s točo', 99: 'Močna nevihta',
};

export function wmoIcon(code) {
  return WMO_ICONS[code] ?? '🌡️';
}

export function wmoLabel(code) {
  return WMO_LABELS[code] ?? '—';
}

export async function fetchHourlyForecast() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    hourly: ['temperature_2m', 'apparent_temperature', 'weather_code', 'precipitation', 'precipitation_probability', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'cape', 'lifted_index'].join(','),
    timezone: 'Europe/Ljubljana',
    forecast_days: '5',
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const json = await res.json();

  const { hourly } = json;
  const now = new Date();
  let lastDate = null;

  return hourly.time
    .map((t, i) => {
      const time = new Date(t);
      const dateKey = time.toLocaleDateString('sl-SI', { timeZone: 'Europe/Ljubljana' });
      const isNewDay = dateKey !== lastDate;
      if (isNewDay) lastDate = dateKey;
      return {
        time,
        temp:       hourly.temperature_2m[i],
        feel:       hourly.apparent_temperature?.[i] ?? null,
        code:       hourly.weather_code[i],
        precip:     hourly.precipitation[i] ?? 0,
        precipProb: hourly.precipitation_probability[i],
        wind:       hourly.wind_speed_10m?.[i]    ?? null,
        windDir:    hourly.wind_direction_10m?.[i] ?? null,
        gust:       hourly.wind_gusts_10m?.[i]    ?? null,
        cape:       hourly.cape?.[i]              ?? null,
        li:         hourly.lifted_index?.[i]      ?? null,
        isNewDay,
      };
    })
    .filter((h) => h.time >= now);
}

/** Napoved vetra – 7 dni urno */
export async function fetchWindForecast() {
  const params = new URLSearchParams({
    latitude: LAT, longitude: LON,
    hourly: ['wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m'].join(','),
    timezone: 'Europe/Ljubljana',
    forecast_days: '7',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { hourly } = await res.json();
  const now = new Date();
  return hourly.time
    .map((t, i) => ({
      time:  new Date(t),
      wind:  hourly.wind_speed_10m?.[i]      ?? null,
      gust:  hourly.wind_gusts_10m?.[i]      ?? null,
      dir:   hourly.wind_direction_10m?.[i]  ?? null,
    }))
    .filter((h) => h.time >= now);
}

/** Trenutna temperatura morja + 7-dnevna napoved */
export async function fetchSeaTemp() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    current: 'sea_surface_temperature',
    daily: 'sea_surface_temperature_max,sea_surface_temperature_min',
    timezone: 'Europe/Ljubljana',
    forecast_days: '7',
  });
  const res = await fetch(`https://marine-api.open-meteo.com/v1/marine?${params}`);
  if (!res.ok) throw new Error(`Marine API HTTP ${res.status}`);
  const json = await res.json();
  const current = json.current?.sea_surface_temperature ?? null;
  const daily = json.daily?.time?.map((date, i) => ({
    date: new Date(date),
    max: json.daily.sea_surface_temperature_max?.[i] ?? null,
    min: json.daily.sea_surface_temperature_min?.[i] ?? null,
  })) ?? [];
  return { current, daily };
}

/** ——————— Plima / oseka ——————— */
// Harmonični model za Koper (Severni Jadran)
// Konstante: [hitrost °/h, amplituda m, faza °]
// Referenčna epoha: 2000-01-01 00:00 UTC
// Faza = G (lokalni zamik) − V0 − u pri epohi
const TIDE_CONST = [
  [28.9841042, 0.117, 147.2], // M2 – glavna lunarna polobroča
  [30.0000000, 0.062, 296.0], // S2 – glavna sončna polobroča
  [15.0410686, 0.074, 345.3], // K1 – lunarna dnevna
  [13.9430356, 0.038, 174.8], // O1 – lunarna dnevna
  [28.4397295, 0.022, 253.7], // N2 – večja lunarna eliptična
];
const TIDE_EPOCH = Date.UTC(2000, 0, 1);

export function calcTides(fromMs = Date.now(), hoursAhead = 36) {
  const STEP_MIN = 15;
  const points = [];
  for (let m = 0; m <= hoursAhead * 60; m += STEP_MIN) {
    const t = new Date(fromMs + m * 60_000);
    const hrs = (t.getTime() - TIDE_EPOCH) / 3_600_000;
    let h = 0;
    for (const [speed, amp, phase] of TIDE_CONST) {
      h += amp * Math.cos((speed * hrs - phase) * (Math.PI / 180));
    }
    points.push({ time: t, level: +h.toFixed(3) });
  }

  // Poišči vrhove (visoka/nizka voda)
  const extrema = [];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i - 1].level, c = points[i].level, n = points[i + 1].level;
    if (c >= p && c >= n && c - Math.min(p, n) > 0.01) {
      extrema.push({ ...points[i], type: 'high' });
    } else if (c <= p && c <= n && Math.max(p, n) - c > 0.01) {
      extrema.push({ ...points[i], type: 'low' });
    }
  }
  return { points, extrema };
}

/** ——————— Kakovost zraka (Open-Meteo) ——————— */
export async function fetchAirQuality() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    current: ['european_aqi', 'pm10', 'pm2_5', 'nitrogen_dioxide', 'ozone'].join(','),
    hourly: ['european_aqi', 'pm10', 'pm2_5'].join(','),
    timezone: 'Europe/Ljubljana',
    forecast_days: '2',
  });
  const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`);
  if (!res.ok) throw new Error(`AQ API HTTP ${res.status}`);
  const json = await res.json();
  const c = json.current ?? {};
  return {
    aqi: c.european_aqi ?? null,
    pm10: c.pm10 ?? null,
    pm25: c.pm2_5 ?? null,
    no2: c.nitrogen_dioxide ?? null,
    ozone: c.ozone ?? null,
  };
}

/** ——————— Požarna nevarnost (FWI, lokalni izračun) ———————
 * Open-Meteo ne ponuja več fire_weather_index (HTTP 400).
 * Izračunamo Canadian FWI iz urnih vremenskih podatkov (poldne + 24h dež).
 */
export async function fetchFireDanger() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    hourly: 'temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation',
    timezone: 'Europe/Ljubljana',
    past_days: '14',
    forecast_days: '7',
    wind_speed_unit: 'kmh',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { hourly } = await res.json();
  if (!hourly?.time?.length) throw new Error('Ni urnih podatkov za FWI');

  // Združi po dnevih: poldne (~12:00 lokalno po Open-Meteo) + 24h padavine
  const byDay = new Map();
  for (let i = 0; i < hourly.time.length; i++) {
    const key = hourly.time[i].slice(0, 10); // YYYY-MM-DD (timezone=Europe/Ljubljana)
    const hour = Number(hourly.time[i].slice(11, 13));
    let day = byDay.get(key);
    if (!day) {
      day = {
        date: new Date(`${key}T12:00:00`),
        temp: null,
        rh: null,
        wind: null,
        rain: 0,
        noonDist: Infinity,
      };
      byDay.set(key, day);
    }
    day.rain += hourly.precipitation?.[i] ?? 0;
    const dist = Math.abs(hour - 12);
    if (dist < day.noonDist) {
      day.noonDist = dist;
      day.temp = hourly.temperature_2m?.[i] ?? null;
      day.rh = hourly.relative_humidity_2m?.[i] ?? null;
      day.wind = hourly.wind_speed_10m?.[i] ?? null;
    }
  }

  const seriesIn = [...byDay.values()]
    .filter((d) => d.temp != null && d.rh != null && d.wind != null)
    .sort((a, b) => a.date - b.date);

  if (seriesIn.length < 3) throw new Error('Premalo dni za izračun FWI');

  const computed = computeFwiSeries(seriesIn);
  const todayKey = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Ljubljana' });
  const startIdx = Math.max(0, computed.findIndex((d) => {
    const k = d.date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Ljubljana' });
    return k >= todayKey;
  }));
  // Danes + naslednjih 6 (skupaj 7) + vremenski vhodi za gasilski povzetek
  return computed.slice(startIdx, startIdx + 7).map((d, i) => {
    const src = seriesIn[startIdx + i];
    return {
      ...d,
      temp: src?.temp ?? null,
      rh: src?.rh ?? null,
      wind: src?.wind ?? null,
      rain: src?.rain ?? null,
    };
  });
}

/** ——————— Napoved za poljubno lokacijo (16 dni + urna) ———————
 * Brez models=icon_seamless: ICON ima le ~7 dni podatkov; privzeti
 * Open-Meteo model vrne polnih 16 dni.
 */
export async function fetchLocationForecast(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current: [
      'temperature_2m', 'apparent_temperature', 'weather_code',
      'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
      'relative_humidity_2m', 'surface_pressure',
    ].join(','),
    hourly: [
      'temperature_2m', 'apparent_temperature', 'weather_code',
      'precipitation', 'precipitation_probability',
      'wind_speed_10m', 'wind_gusts_10m',
      'snowfall', 'snow_depth', 'freezinglevel_height',
      'cape', 'lifted_index',
      'temperature_850hPa', 'temperature_700hPa',
    ].join(','),
    daily: [
      'weather_code', 'temperature_2m_max', 'temperature_2m_min',
      'precipitation_sum', 'precipitation_probability_max',
      'wind_speed_10m_max', 'wind_gusts_10m_max', 'uv_index_max',
      'snowfall_sum', 'precipitation_hours',
    ].join(','),
    timezone: 'auto',
    forecast_days: '16',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { current, hourly, daily } = await res.json();

  const now = new Date();
  return {
    current: {
      temp:     current?.temperature_2m       ?? null,
      feel:     current?.apparent_temperature ?? null,
      code:     current?.weather_code         ?? null,
      wind:     current?.wind_speed_10m       ?? null,
      windDir:  current?.wind_direction_10m   ?? null,
      gust:     current?.wind_gusts_10m       ?? null,
      humidity: current?.relative_humidity_2m ?? null,
      pressure: current?.surface_pressure     ?? null,
    },
    hourly: (hourly?.time ?? [])
      .map((t, i) => {
        const time = new Date(t);
        return {
          time,
          temp:       hourly.temperature_2m?.[i]          ?? null,
          feel:       hourly.apparent_temperature?.[i]    ?? null,
          code:       hourly.weather_code?.[i]            ?? null,
          precip:     hourly.precipitation?.[i]           ?? 0,
          precipProb: hourly.precipitation_probability?.[i] ?? null,
          wind:       hourly.wind_speed_10m?.[i]          ?? null,
          gust:       hourly.wind_gusts_10m?.[i]          ?? null,
          snowfall:   hourly.snowfall?.[i]           ?? 0,
          snowDepth:  hourly.snow_depth?.[i]          ?? null,
          freezeLevel: hourly.freezinglevel_height?.[i] ?? null,
          cape:       hourly.cape?.[i]               ?? null,
          li:         hourly.lifted_index?.[i]       ?? null,
          t850:       hourly['temperature_850hPa']?.[i] ?? null,
          t700:       hourly['temperature_700hPa']?.[i] ?? null,
        };
      })
      .filter(h => h.time >= now),
    daily: (daily?.time ?? [])
      .map((date, i) => ({
        date:      new Date(date),
        code:      daily.weather_code?.[i]              ?? null,
        max:       daily.temperature_2m_max?.[i]        ?? null,
        min:       daily.temperature_2m_min?.[i]        ?? null,
        rain:      daily.precipitation_sum?.[i]         ?? 0,
        rainProb:  daily.precipitation_probability_max?.[i] ?? null,
        windMax:   daily.wind_speed_10m_max?.[i]        ?? null,
        gustMax:   daily.wind_gusts_10m_max?.[i]        ?? null,
        uvMax:     daily.uv_index_max?.[i]              ?? null,
        snow:      daily.snowfall_sum?.[i]           ?? 0,
        precipHrs: daily.precipitation_hours?.[i]    ?? null,
      }))
      .filter((d) => d.max != null || d.min != null),
  };
}

/** ——————— Opozorila (izpeljana iz Open-Meteo napovedi) ——————— */
export async function fetchWarnings() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    daily: [
      'weather_code', 'temperature_2m_max', 'temperature_2m_min',
      'precipitation_sum', 'wind_gusts_10m_max', 'snowfall_sum',
    ].join(','),
    timezone: 'Europe/Ljubljana',
    forecast_days: '16',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { daily } = await res.json();

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  const warnings = [];
  const nowHour = new Date().getHours();

  daily.time.forEach((date, i) => {
    // Danes preskočimo — trenutne razmere so vidne v ostalih karticah
    if (i === 0) return;
    const d = {
      date: new Date(date),
      code: daily.weather_code[i],
      max:  daily.temperature_2m_max[i]  ?? null,
      min:  daily.temperature_2m_min[i]  ?? null,
      rain: daily.precipitation_sum[i]   ?? 0,
      gust: daily.wind_gusts_10m_max[i]  ?? 0,
      snow: daily.snowfall_sum[i]        ?? 0,
    };
    const lbl = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : DAY_SL[d.date.getDay()] + ' ' + d.date.getDate() + '.';

    if (d.code >= 95)
      warnings.push({ icon: '⛈️', title: 'Nevihta', desc: `${lbl} · ${WMO_LABELS[d.code] ?? ''}`, level: d.code >= 99 ? 'red' : d.code >= 96 ? 'orange' : 'yellow', day: i, href: '#sec-toca' });

    if (d.gust >= 70)
      warnings.push({ icon: '💨', title: 'Sunki vetra', desc: `${lbl} · do ${Math.round(d.gust)} km/h`, level: d.gust >= 120 ? 'red' : d.gust >= 90 ? 'orange' : 'yellow', day: i, href: '#sec-veter' });

    if (d.rain >= 30)
      warnings.push({ icon: '🌧️', title: 'Obilne padavine', desc: `${lbl} · ${d.rain.toFixed(0)} mm`, level: d.rain >= 100 ? 'red' : d.rain >= 60 ? 'orange' : 'yellow', day: i, href: '#sec-radar' });

    if (d.max != null && d.max >= 35)
      warnings.push({ icon: '🌡️', title: 'Vročinski val', desc: `${lbl} · do ${Math.round(d.max)}°C`, level: d.max >= 40 ? 'red' : d.max >= 38 ? 'orange' : 'yellow', day: i, href: '#sec-danes' });

    if (d.snow >= 20)
      warnings.push({ icon: '❄️', title: 'Obilno sneženje', desc: `${lbl} · ${d.snow.toFixed(0)} cm`, level: d.snow >= 60 ? 'red' : d.snow >= 40 ? 'orange' : 'yellow', day: i, href: '#sec-sneg' });
  });

  return warnings;
}

/** ——————— Windy – napoved valov (gfsWave) ——————— */
const WINDY_KEY = '58UhOvksR2vlquJJOYKnpoCAAfgscf9e';

export async function fetchWindyWaves() {
  const res = await fetch('https://api.windy.com/api/point-forecast/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lat: LAT, lon: LON,
      model: 'gfsWave',
      parameters: ['waves'],
      levels: ['surface'],
      key: WINDY_KEY,
    }),
  });
  if (!res.ok) throw new Error(`Windy HTTP ${res.status}`);
  const d = await res.json();
  if (d.error) throw new Error(d.message ?? d.error);

  const now = Date.now();
  return d.ts
    .map((t, i) => ({
      time:   new Date(t),
      height: d['waves_height-surface'][i] ?? null,
      dir:    d['waves_direction-surface'][i] ?? null,
      period: d['waves_period-surface'][i] ?? null,
    }))
    .filter(p => p.time.getTime() >= now - 3_600_000)
    .slice(0, 16); // ~2 dni pri 3h korakih
}

/** ——————— Napoved za več lokacij hkrati ——————— */
export async function fetchMultiLocation(locations) {
  const lats = locations.map(l => l.lat).join(',');
  const lons = locations.map(l => l.lon).join(',');
  const params = new URLSearchParams({
    latitude: lats, longitude: lons,
    current: ['temperature_2m', 'weather_code', 'wind_speed_10m'].join(','),
    daily: ['temperature_2m_max', 'temperature_2m_min', 'precipitation_sum'].join(','),
    timezone: 'auto',
    forecast_days: '1',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const results = Array.isArray(json) ? json : [json];
  return results.map((r, i) => ({
    ...locations[i],
    temp:   r.current?.temperature_2m ?? null,
    code:   r.current?.weather_code   ?? null,
    wind:   r.current?.wind_speed_10m ?? null,
    maxToday: r.daily?.temperature_2m_max?.[0] ?? null,
    minToday: r.daily?.temperature_2m_min?.[0] ?? null,
    rain:   r.daily?.precipitation_sum?.[0] ?? 0,
  }));
}

export async function reverseGeocode(lat, lon) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&zoom=10`,
      { headers: { 'Accept-Language': 'sl' } }
    );
    if (!res.ok) return null;
    const j = await res.json();
    const a = j.address ?? {};
    return a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? null;
  } catch {
    return null;
  }
}

export async function fetchForecast() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'precipitation_probability_max',
      'sunrise',
      'sunset',
    ].join(','),
    timezone: 'Europe/Ljubljana',
    forecast_days: '16',
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const json = await res.json();

  const { daily } = json;
  return daily.time.map((date, i) => ({
    date:     new Date(date),
    code:     daily.weather_code[i],
    max:      daily.temperature_2m_max[i],
    min:      daily.temperature_2m_min[i],
    rain:     daily.precipitation_sum[i],
    rainProb: daily.precipitation_probability_max[i],
    sunrise:  daily.sunrise?.[i] ? new Date(daily.sunrise[i]) : null,
    sunset:   daily.sunset?.[i]  ? new Date(daily.sunset[i])  : null,
  }));
}

/** Primerjava modelov (ECMWF / ICON / GFS).
 * WRF ni javno na voljo v brskalniku; Met.no blokira brskalniške User-Agent.
 * Vsi trije modeli pridejo iz Open-Meteo (CORS, brez ključa).
 */
export const FORECAST_MODELS = [
  { id: 'ecmwf_ifs025',   key: 'ecmwf_ifs025',   short: 'ECMWF', name: 'ECMWF IFS 0.25°', days: 15 },
  { id: 'icon_seamless',  key: 'icon_seamless',  short: 'ICON',  name: 'DWD ICON',        days: 7  },
  { id: 'gfs_seamless',   key: 'gfs_seamless',   short: 'GFS',   name: 'NOAA GFS',        days: 16 },
];

export async function fetchModelComparison() {
  const modelKeys = FORECAST_MODELS.map((m) => m.key).join(',');
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
    ].join(','),
    models: modelKeys,
    timezone: 'Europe/Ljubljana',
    forecast_days: '7', // skupni horizont (ICON)
  });

  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { daily } = await res.json();
  if (!daily?.time?.length) throw new Error('Ni podatkov modelov');

  return {
    days: daily.time.map((date, i) => {
      const models = {};
      for (const m of FORECAST_MODELS) {
        const max = daily[`temperature_2m_max_${m.key}`]?.[i] ?? null;
        const min = daily[`temperature_2m_min_${m.key}`]?.[i] ?? null;
        if (max == null && min == null) {
          models[m.id] = null;
          continue;
        }
        models[m.id] = {
          code: daily[`weather_code_${m.key}`]?.[i] ?? null,
          max,
          min,
          rain: daily[`precipitation_sum_${m.key}`]?.[i] ?? 0,
        };
      }
      return { date: new Date(date), models };
    }),
    models: FORECAST_MODELS,
  };
}

/** Nivoji, iz katerih izračunamo višino izoterme 0 °C (poleg temperature pri tleh). */
const FL_LEVELS = [925, 850, 800, 700];
/** Ocena meje sneženja = izoterma 0 °C minus ta odmik (pravilo palca 200–400 m). */
export const SNOW_LINE_OFFSET_M = 300;

const median = (arr) => {
  const v = arr.filter((x) => x != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/**
 * Višina izoterme 0 °C iz profila: temperatura pri tleh + tlačni nivoji.
 * Prvi prehod čez 0 °C od tal navzgor, linearna interpolacija. Isti postopek za vse modele
 * (modelni `freezinglevel_height` se med modeli razlikuje do ~800 m, ECMWF ga sploh ne vrača).
 */
function isothermHeight(hourly, model, i, groundElev) {
  const pts = [];
  const t2 = hourly[`temperature_2m_${model}`]?.[i];
  if (t2 != null) pts.push([groundElev, t2]);
  for (const p of FL_LEVELS) {
    const z = hourly[`geopotential_height_${p}hPa_${model}`]?.[i];
    const t = hourly[`temperature_${p}hPa_${model}`]?.[i];
    if (z != null && t != null && z > groundElev) pts.push([z, t]);
  }
  if (pts.length < 2) return null;
  pts.sort((a, b) => a[0] - b[0]);
  if (pts[0][1] <= 0) return pts[0][0];
  for (let k = 0; k < pts.length - 1; k++) {
    const [z1, t1] = pts[k];
    const [z2, t2b] = pts[k + 1];
    if (t1 > 0 && t2b <= 0) return z1 + (t1 / (t1 - t2b)) * (z2 - z1);
  }
  return null; // nad najvišjim nivojem (700 hPa) ni prehoda
}

/**
 * Snežna meja: izoterma 0 °C kot mediana treh modelov (ECMWF, ICON, GFS) + razpon modelov
 * + ocena meje sneženja. Vir: Open-Meteo, profil temperature po tlačnih nivojih.
 */
export async function fetchFreezingLevel() {
  const vars = ['temperature_2m', ...FL_LEVELS.flatMap((p) => [`temperature_${p}hPa`, `geopotential_height_${p}hPa`])];
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    hourly: vars.join(','),
    models: FORECAST_MODELS.map((m) => m.key).join(','),
    timezone: 'Europe/Ljubljana',
    forecast_days: '7',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const json = await res.json();
  const { hourly } = json;
  if (!hourly?.time?.length) throw new Error('Ni podatkov snežne meje');
  const groundElev = json.elevation ?? STATION_ELEV_M;

  const now = Date.now();
  const points = hourly.time.map((t, i) => {
    const perModel = {};
    for (const m of FORECAST_MODELS) perModel[m.short] = isothermHeight(hourly, m.key, i, groundElev);
    const vals = Object.values(perModel).filter((v) => v != null);
    const height = median(vals);
    return {
      key: t,
      time: new Date(t),
      height,
      min: vals.length ? Math.min(...vals) : null,
      max: vals.length ? Math.max(...vals) : null,
      perModel,
      snowLine: height != null ? Math.max(0, height - SNOW_LINE_OFFSET_M) : null,
      models: vals.length,
    };
  });

  const current = points.find((p) => p.time.getTime() >= now) ?? points[0];
  const daily = [];
  const byDay = new Map();
  for (const p of points) {
    const key = p.key.slice(0, 10);
    const hour = Number(p.key.slice(11, 13));
    let day = byDay.get(key);
    if (!day) {
      day = { key, date: new Date(`${key}T12:00:00`), height: null, noonDist: Infinity };
      byDay.set(key, day);
    }
    const dist = Math.abs(hour - 12);
    if (p.height != null && dist < day.noonDist) {
      day.noonDist = dist;
      day.height = p.height;
      day.min = p.min;
      day.max = p.max;
      day.snowLine = p.snowLine;
    }
  }
  for (const d of [...byDay.values()].sort((a, b) => a.date - b.date).slice(0, 7)) daily.push(d);

  return { current, daily, byHour: new Map(points.map((p) => [p.key, p.height])), stationElev: groundElev };
}

/**
 * Snežna napoved za Rakitovec – dnevni sneg (cm), urna naslednja 48h, snežna meja.
 */
export async function fetchSnowForecast() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'snowfall_sum',
      'precipitation_probability_max',
    ].join(','),
    hourly: [
      'snowfall',
      'temperature_2m',
      'precipitation',
      'weather_code',
    ].join(','),
    timezone: 'Europe/Ljubljana',
    forecast_days: '7',
  });
  const [res, fl] = await Promise.all([
    fetch(`https://api.open-meteo.com/v1/forecast?${params}`),
    fetchFreezingLevel().catch(() => null),
  ]);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { daily, hourly } = await res.json();
  if (!daily?.time?.length) throw new Error('Ni snežne napovedi');

  // Poldnevna izoterma 0 °C (mediana modelov) po dnevih
  const freezeByDay = new Map((fl?.daily ?? []).map((d) => [d.key, { height: d.height }]));

  const days = daily.time.map((t, i) => {
    const snow = daily.snowfall_sum?.[i] ?? 0;
    const rain = daily.precipitation_sum?.[i] ?? 0;
    const min = daily.temperature_2m_min?.[i] ?? null;
    const max = daily.temperature_2m_max?.[i] ?? null;
    const freeze = freezeByDay.get(t)?.height ?? null;
    let kind = 'dry';
    if (snow >= 0.5) kind = 'snow';
    else if (rain >= 1 && ((min != null && min <= 1.5) || (freeze != null && freeze <= STATION_ELEV_M + 200))) {
      kind = 'mix';
    } else if (rain >= 0.5) kind = 'rain';
    return {
      date: new Date(`${t}T12:00:00`),
      code: daily.weather_code?.[i] ?? null,
      max,
      min,
      rain,
      snow,
      rainProb: daily.precipitation_probability_max?.[i] ?? null,
      freeze,
      kind,
      atStation: snow >= 0.5 || (kind === 'mix' && freeze != null && freeze <= STATION_ELEV_M + 100),
    };
  });

  const now = Date.now();
  const next48 = [];
  if (hourly?.time?.length) {
    for (let i = 0; i < hourly.time.length; i++) {
      const time = new Date(hourly.time[i]);
      if (time.getTime() < now - 3600_000) continue;
      if (next48.length >= 48) break;
      next48.push({
        time,
        snow: hourly.snowfall?.[i] ?? 0,
        precip: hourly.precipitation?.[i] ?? 0,
        temp: hourly.temperature_2m?.[i] ?? null,
        code: hourly.weather_code?.[i] ?? null,
        freeze: fl?.byHour.get(hourly.time[i]) ?? null,
      });
    }
  }

  const snowDays = days.filter((d) => d.snow >= 0.5);
  const totalSnow = days.reduce((s, d) => s + (d.snow || 0), 0);
  const nextSnow = snowDays[0] ?? days.find((d) => d.kind === 'mix') ?? null;

  return {
    days,
    next48,
    totalSnow,
    nextSnow,
    stationElev: STATION_ELEV_M,
  };
}

/** Včerajšnja napoved modelov (previous runs) za primerjavo s postajo */
export async function fetchYesterdayModels(dateKey) {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
    models: FORECAST_MODELS.map((m) => m.key).join(','),
    timezone: 'Europe/Ljubljana',
    start_date: dateKey,
    end_date: dateKey,
  });
  const res = await fetch(`https://previous-runs-api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Previous-runs HTTP ${res.status}`);
  const { daily } = await res.json();
  if (!daily?.time?.length) throw new Error('Ni včerajšnje napovedi');

  const i = 0;
  const out = {};
  for (const m of FORECAST_MODELS) {
    out[m.id] = {
      short: m.short,
      max: daily[`temperature_2m_max_${m.key}`]?.[i] ?? null,
      min: daily[`temperature_2m_min_${m.key}`]?.[i] ?? null,
      rain: daily[`precipitation_sum_${m.key}`]?.[i] ?? null,
    };
  }
  return { dateKey, models: out };
}

/**
 * Pretekle napovedi modelov (Open-Meteo Previous Runs) – urna temperatura, UTC.
 * `previous_dayN` = napoved iz zagona približno N dni pred veljavnim časom.
 * Višina: privzeta višina Open-Meteo za točko (547 m), enako kot ostale napovedi portala.
 * ICON za 7 dni nima podatkov → serija ostane prazna (UI jo označi kot »ni na voljo«).
 * @param {number} days – koliko dni nazaj (do včeraj)
 * @returns {Promise<{ start: number, end: number, series: Record<string, Record<number, {times:number[], values:Array<number|null>}>> }>}
 */
export async function fetchPreviousRunsHourly(days) {
  const horizons = [1, 2, 3, 7];
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    hourly: horizons.map((d) => `temperature_2m_previous_day${d}`).join(','),
    models: FORECAST_MODELS.map((m) => m.key).join(','),
    timezone: 'UTC',
    past_days: String(days),
    forecast_days: '0',
  });
  const res = await fetch(`https://previous-runs-api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Previous-runs HTTP ${res.status}`);
  const { hourly } = await res.json();
  if (!hourly?.time?.length) throw new Error('Ni preteklih napovedi');

  const times = hourly.time.map((t) => Date.parse(`${t}Z`));
  const series = {};
  for (const m of FORECAST_MODELS) {
    series[m.id] = {};
    for (const d of horizons) {
      const values = hourly[`temperature_2m_previous_day${d}_${m.key}`] ?? [];
      const any = values.some((v) => v != null);
      series[m.id][d * 24] = any ? { times, values } : null;
    }
  }
  return { start: times[0], end: times[times.length - 1] + 3600_000, series };
}

/** Urni vhodi za lokalna opozorila (72 h): 3 modeli, UTC. Brez ključa, CORS. */
const ALERT_VARS = {
  temp: 'temperature_2m', feel: 'apparent_temperature', dew: 'dew_point_2m', cloud: 'cloud_cover',
  precip: 'precipitation', showers: 'showers', code: 'weather_code',
  gust: 'wind_gusts_10m', wind: 'wind_speed_10m', dir: 'wind_direction_10m',
  wind850: 'wind_speed_850hPa', dir850: 'wind_direction_850hPa',
  cape: 'cape', cin: 'convective_inhibition', li: 'lifted_index',
  vis: 'visibility', pressure: 'pressure_msl', soil: 'soil_temperature_0cm',
};

export async function fetchAlertForecast() {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    hourly: Object.values(ALERT_VARS).join(','),
    models: FORECAST_MODELS.map((m) => m.key).join(','),
    timezone: 'UTC',
    past_days: '1',
    forecast_days: '4',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { hourly } = await res.json();
  if (!hourly?.time?.length) throw new Error('Ni urnih podatkov');
  const times = hourly.time.map((t) => Date.parse(`${t}Z`));
  const models = {};
  for (const m of FORECAST_MODELS) {
    const s = {};
    for (const [k, v] of Object.entries(ALERT_VARS)) s[k] = hourly[`${v}_${m.key}`] ?? [];
    models[m.short] = s;
  }
  return { times, models, fetchedAt: Date.now() };
}

/** Urni vhodi za indeks drv (3 dni nazaj + 7 dni naprej), združeni čez modele. Brez ključa, CORS. */
const FW_VARS = {
  temp: 'temperature_2m', feel: 'apparent_temperature', rh: 'relative_humidity_2m',
  wind: 'wind_speed_10m', gust: 'wind_gusts_10m', dir: 'wind_direction_10m',
  precip: 'precipitation', code: 'weather_code', vis: 'visibility', cape: 'cape',
  snowfall: 'snowfall', soil: 'soil_moisture_0_to_1cm',
};

function mergeModels(arrs, how) {
  const n = Math.max(...arrs.map((a) => a.length));
  const out = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const v = arrs.map((a) => a[i]).filter((x) => x != null && Number.isFinite(x));
    if (!v.length) continue;
    const sorted = [...v].sort((a, b) => a - b);
    if (how === 'max') out[i] = sorted[sorted.length - 1];
    else if (how === 'min') out[i] = sorted[0];
    else if (how === 'mean') out[i] = v.reduce((a, b) => a + b, 0) / v.length;
    else if (how === 'dir') {
      const x = v.reduce((s, d) => s + Math.cos((d * Math.PI) / 180), 0);
      const y = v.reduce((s, d) => s + Math.sin((d * Math.PI) / 180), 0);
      out[i] = (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
    } else out[i] = sorted[Math.floor(sorted.length / 2)]; // mediana (zgornja)
  }
  return out;
}

export async function fetchFirewoodForecast() {
  const params = new URLSearchParams({
    latitude: LAT, longitude: LON,
    hourly: Object.values(FW_VARS).join(','),
    models: FORECAST_MODELS.map((m) => m.key).join(','),
    timezone: 'UTC', past_days: '3', forecast_days: '7',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { hourly } = await res.json();
  if (!hourly?.time?.length) throw new Error('Ni urnih podatkov');
  const how = { gust: 'max', precip: 'mean', code: 'max', vis: 'min', cape: 'max', snowfall: 'max', dir: 'dir' };
  const out = {};
  for (const [k, v] of Object.entries(FW_VARS)) {
    const arrs = FORECAST_MODELS.map((m) => hourly[`${v}_${m.key}`]).filter(Boolean);
    if (!arrs.length && hourly[v]) arrs.push(hourly[v]);
    out[k] = arrs.length ? mergeModels(arrs, how[k] ?? 'median') : new Array(hourly.time.length).fill(null);
  }
  return { times: hourly.time.map((t) => Date.parse(`${t}Z`)), hourly: out, fetchedAt: Date.now() };
}

/** Urna temperatura po modelih za kombinirano napoved IKOPER43 (1 dan nazaj, 7 naprej; UTC). Brez ključa, CORS. */
export async function fetchCombinedTemperature() {
  const params = new URLSearchParams({
    latitude: LAT, longitude: LON,
    hourly: 'temperature_2m',
    models: FORECAST_MODELS.map((m) => m.key).join(','),
    timezone: 'UTC', past_days: '1', forecast_days: '7',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const json = await res.json();
  const { hourly } = json;
  if (!hourly?.time?.length) throw new Error('Ni urnih podatkov');
  const models = {};
  for (const m of FORECAST_MODELS) models[m.short] = hourly[`temperature_2m_${m.key}`] ?? [];
  return {
    times: hourly.time.map((t) => Date.parse(`${t}Z`)),
    models,
    elevation: json.elevation ?? null,
    fetchedAt: Date.now(),
  };
}

/** Morje (valovi, gladina) – točka v Koprskem zalivu; Open-Meteo Marine, brez ključa. */
export async function fetchAlertMarine(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    hourly: 'wave_height,sea_level_height_msl',
    timezone: 'UTC',
    forecast_days: '4',
  });
  const res = await fetch(`https://marine-api.open-meteo.com/v1/marine?${params}`);
  if (!res.ok) throw new Error(`Marine HTTP ${res.status}`);
  const { hourly } = await res.json();
  if (!hourly?.time?.length) throw new Error('Ni morskih podatkov');
  return {
    times: hourly.time.map((t) => Date.parse(`${t}Z`)),
    wave: hourly.wave_height ?? [],
    seaLevel: hourly.sea_level_height_msl ?? [],
  };
}

/** —— Meteogram-lite (ECMWF ENS) —— */
function percentile(sorted, p) {
  if (!sorted?.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] * (1 - (idx - lo)) + sorted[hi] * (idx - lo);
}

function memberKeys(hourly, prefix) {
  return Object.keys(hourly)
    .filter((k) => k === prefix || k.startsWith(`${prefix}_member`))
    .sort();
}

function valuesAt(hourly, keys, i) {
  const out = [];
  for (const k of keys) {
    const v = hourly[k]?.[i];
    if (v != null && Number.isFinite(v)) out.push(v);
  }
  out.sort((a, b) => a - b);
  return out;
}

/**
 * ECMWF IFS ensemble za Koper – mediana + pas 10–90 %.
 * Vir: Open-Meteo Ensemble API (brez ključa, CORS).
 */
export async function fetchMeteogramEnsemble({ days = 7, stepHours = 3 } = {}) {
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    models: 'ecmwf_ifs025',
    hourly: 'temperature_2m,precipitation',
    timezone: 'Europe/Ljubljana',
    forecast_days: String(Math.min(35, Math.max(1, days))),
  });

  const res = await fetch(`https://ensemble-api.open-meteo.com/v1/ensemble?${params}`);
  if (!res.ok) throw new Error(`Ensemble HTTP ${res.status}`);
  const json = await res.json();
  const { hourly } = json;
  if (!hourly?.time?.length) throw new Error('Ni ensemble podatkov');

  const tempKeys = memberKeys(hourly, 'temperature_2m');
  const rainKeys = memberKeys(hourly, 'precipitation');
  if (tempKeys.length < 5) throw new Error('Premalo ensemble članov');

  const now = Date.now() - 30 * 60_000;
  const points = [];
  for (let i = 0; i < hourly.time.length; i++) {
    const time = new Date(hourly.time[i]);
    if (time.getTime() < now) continue;
    const hour = Number(hourly.time[i].slice(11, 13));
    if (stepHours > 1 && hour % stepHours !== 0) continue;

    const temps = valuesAt(hourly, tempKeys, i);
    const rains = valuesAt(hourly, rainKeys, i);
    if (!temps.length) continue;

    points.push({
      time,
      tempMedian: percentile(temps, 0.5),
      tempP10: percentile(temps, 0.1),
      tempP90: percentile(temps, 0.9),
      rainMedian: rains.length ? percentile(rains, 0.5) : 0,
      rainP90: rains.length ? percentile(rains, 0.9) : 0,
      members: temps.length,
    });
  }

  // Dnevni povzetek (iz vseh ur, ne samo vzorca)
  const dayMap = new Map();
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Ljubljana' });
  for (let i = 0; i < hourly.time.length; i++) {
    const time = new Date(hourly.time[i]);
    if (time.getTime() < now) continue;
    const key = fmt.format(time);
    const temps = valuesAt(hourly, tempKeys, i);
    const rains = valuesAt(hourly, rainKeys, i);
    if (!temps.length) continue;
    let day = dayMap.get(key);
    if (!day) {
      day = {
        date: new Date(`${key}T12:00:00`),
        tMinMed: [],
        tMaxMed: [],
        tMinP10: [],
        tMaxP90: [],
        rainMedSum: 0,
        rainP90Sum: 0,
      };
      dayMap.set(key, day);
    }
    const med = percentile(temps, 0.5);
    day.tMinMed.push(med);
    day.tMaxMed.push(med);
    day.tMinP10.push(percentile(temps, 0.1));
    day.tMaxP90.push(percentile(temps, 0.9));
    day.rainMedSum += rains.length ? percentile(rains, 0.5) : 0;
    day.rainP90Sum += rains.length ? percentile(rains, 0.9) : 0;
  }

  const daily = [...dayMap.values()].map((d) => ({
    date: d.date,
    tMin: Math.min(...d.tMinMed),
    tMax: Math.max(...d.tMaxMed),
    tMinP10: Math.min(...d.tMinP10),
    tMaxP90: Math.max(...d.tMaxP90),
    rainMedian: d.rainMedSum,
    rainP90: d.rainP90Sum,
  }));

  return {
    model: 'ECMWF IFS ENS 0.25°',
    members: tempKeys.length,
    points,
    daily,
  };
}
