/**
 * Podatki observatorija: reanaliza ERA5 (Open-Meteo Historical API),  samo dnevne vrednosti.
 * Hramba: pomnilnik in začasno sessionStorage (izbriše se ob zaprtju zavihka, velja le isti dan); brez trajnega arhiva.
 * Naloži se šele ob odprtju strani. Starejše obdobje se zahteva le, ko ga uporabnik izbere.
 */
import { KLIMA } from './klima-config.js';
import { cleanDays, lastDataKey } from './klima-stats.js';
import { localDateKey } from './alerts-engine.js';
import { addDays, stationDailyRain } from './agro-water.js';
import { fetchMonthReadings, fetchYearReadings } from './sheets.js';
import { YEAR_SHEETS } from './config.js';

const num = (v) => (v == null || !Number.isFinite(v) ? null : v);
const cache = new Map(); // locationId → data
const STORE = 'klima-era5-v1:';

/** Niz iz začasne hrambe; samo če je bil naložen danes. */
function restore(locationId) {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE + locationId));
    if (!s || localDateKey(s.fetchedAt) !== localDateKey(Date.now())) return null;
    const { rows, ...meta } = s;
    const map = new Map(rows.map(([key, tmean, tmax, tmin, p]) => [key, { key, tmean, tmax, tmin, p }]));
    return { ...meta, map };
  } catch { return null; }
}

function persist(locationId, { map, ...meta }) {
  try {
    const rows = [...map.values()].map((d) => [d.key, d.tmean, d.tmax, d.tmin, d.p]);
    sessionStorage.setItem(STORE + locationId, JSON.stringify({ ...meta, rows }));
  } catch { /* poln ali onemogočen sessionStorage: ostane pomnilnik */ }
}

/**
 * @returns {{map, lastKey, startYear, duplicates, invalid, elevation, fetchedAt}}
 */
export async function loadEra5(locationId, startYear, { signal, force = false } = {}) {
  const hit = cache.get(locationId) ?? (force ? null : restore(locationId));
  if (hit) cache.set(locationId, hit);
  if (!force && hit && hit.startYear <= startYear) return hit;
  const loc = KLIMA.locations[locationId];
  // december predhodnega leta zaradi meteorološke zime
  const startOf = (y) => (y <= KLIMA.firstYear ? `${KLIMA.firstYear}-01-01` : `${y - 1}-12-01`);
  // če del niza že imamo, zahtevamo samo manjkajoči starejši del (omejitve API)
  const older = !force && hit ? hit : null;
  const params = new URLSearchParams({
    latitude: loc.lat, longitude: loc.lon, elevation: loc.elevation, timezone: 'Europe/Ljubljana', models: 'era5',
    start_date: startOf(startYear),
    end_date: older ? addDays(startOf(older.startYear), -1) : addDays(localDateKey(Date.now()), -1),
    daily: 'temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum',
  });
  const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`, { signal });
  if (res.status === 429) throw new Error('Open-Meteo: dosežena je omejitev zahtevkov, poskusite pozneje');
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const j = await res.json();
  if (!j.daily?.time?.length) throw new Error('Ni podatkov');
  const q = j.daily;
  const part = cleanDays(q.time.map((key, i) => ({
    key, tmean: num(q.temperature_2m_mean[i]), tmax: num(q.temperature_2m_max[i]), tmin: num(q.temperature_2m_min[i]), p: num(q.precipitation_sum[i]),
  })));
  const map = older ? new Map([...part.map, ...older.map]) : part.map;
  const duplicates = part.duplicates + (older?.duplicates ?? 0);
  const invalid = part.invalid + (older?.invalid ?? 0);
  const lastKey = lastDataKey(map);
  if (!lastKey) throw new Error('Ni veljavnih podatkov');
  const data = { map, lastKey, startYear, duplicates, invalid, elevation: j.elevation ?? loc.elevation, fetchedAt: Date.now() };
  cache.set(locationId, data);
  persist(locationId, data);
  return data;
}

/** Meritve postaje v tekočem mesecu (samo za ločen prikaz; brez normale). */
export async function loadStationMonth() {
  const today = localDateKey(Date.now());
  const [y, m] = today.split('-').map(Number);
  const { readings } = await fetchMonthReadings(y, m);
  const temps = readings.map((r) => r.temp).filter((v) => v != null && Number.isFinite(v));
  if (!temps.length) return null;
  const rain = stationDailyRain(readings);
  const last = readings.reduce((a, r) => (r.time && (!a || r.time > a) ? r.time : a), null);
  return {
    tmean: temps.reduce((a, b) => a + b, 0) / temps.length,
    tmax: Math.max(...temps), tmin: Math.min(...temps),
    precip: [...rain.values()].reduce((a, d) => a + d.mm, 0),
    days: rain.size, incompleteDays: [...rain.entries()].filter(([k, d]) => !d.complete && k !== today).length,
    last,
  };
}

let stationPromise = null;
/** Vse urne meritve postaje (2020–danes), en zahtevek na leto, samo v pomnilniku. */
export function loadStationAll({ force = false } = {}) {
  if (force) stationPromise = null;
  stationPromise ??= (async () => {
    const years = Object.keys(YEAR_SHEETS).map(Number).sort((a, b) => a - b);
    const all = []; const failed = [];
    for (const y of years) {
      try { for (const r of await fetchYearReadings(y)) all.push(r); } catch { failed.push(y); }
    }
    if (!all.length) throw new Error('Meritve postaje niso dostopne');
    return { readings: all, failed };
  })().catch((e) => { stationPromise = null; throw e; });
  return stationPromise;
}

/** Kraji po mrežnih celicah ERA5; znotraj celice reanaliza krajev ne loči. */
export const CELLS = [
  { id: 'obala', label: 'Obalna celica', places: 'Koper, Izola, Piran, Portorož, Ankaran', lat: 45.543, lon: 13.7135 },
  { id: 'kras', label: 'Kraška celica', places: 'Črni Kal, Rakitovec, Kozina, Slavnik', lat: 45.469639, lon: 13.971358 },
];

let cellsCache = null;
/** Obe celici v enem zahtevku, brez višinske prilagoditve (`elevation=nan`). */
export async function loadCells(fromYear, toYear) {
  const key = `${fromYear}-${toYear}`;
  if (cellsCache?.key === key) return cellsCache.cells;
  const params = new URLSearchParams({
    latitude: CELLS.map((c) => c.lat).join(','), longitude: CELLS.map((c) => c.lon).join(','),
    elevation: CELLS.map(() => 'nan').join(','), timezone: 'Europe/Ljubljana', models: 'era5',
    start_date: `${fromYear}-01-01`, end_date: `${toYear}-12-31`,
    daily: 'temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum',
  });
  const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`);
  if (res.status === 429) throw new Error('Open-Meteo: dosežena je omejitev zahtevkov, poskusite pozneje');
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const j = await res.json();
  if (!Array.isArray(j) || j.length !== CELLS.length) throw new Error('Nepričakovan odgovor');
  const cells = CELLS.map((c, n) => {
    const q = j[n].daily;
    const { map } = cleanDays(q.time.map((k, i) => ({
      key: k, tmean: num(q.temperature_2m_mean[i]), tmax: num(q.temperature_2m_max[i]), tmin: num(q.temperature_2m_min[i]), p: num(q.precipitation_sum[i]),
    })));
    return { ...c, elevation: j[n].elevation, map };
  });
  cellsCache = { key, cells };
  return cells;
}

/** Že naloženi niz (pomnilnik ali začasna hramba) brez zahtevka na API. */
export function peekEra5(locationId) {
  return cache.get(locationId) ?? restore(locationId);
}
