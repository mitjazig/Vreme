/**
 * Podatki za agrometeorologijo: ENA napoved (tla, ET₀, dnevne vrednosti), ENA zgodovina (reanaliza ERA5 – dnevno)
 * in meritve padavin postaje. Samo v pomnilniku; skupen `cached` brez podvojenih zahtevkov.
 */
import { cached, loadAlerts } from './alerts-data.js';
import { fetchReadingsRange } from './sheets.js';
import { fetchAlertForecast } from './forecast.js';
import { localDateKey, zonedMs } from './alerts-engine.js';
import { stationDailyRain, mergeDaily, addDays } from './agro-water.js';
import { AGRO } from './agro-config.js';
import { STATION } from './live-geo.js';

const TZ = 'Europe/Ljubljana';
const HOUR = 3600_000;
const num = (v) => (v == null || !Number.isFinite(v) ? null : v);

async function fetchAgroForecast() {
  const hourly = [...AGRO.soilTemp, ...AGRO.soilMoisture].map((d) => d.key);
  const params = new URLSearchParams({
    latitude: STATION.lat, longitude: STATION.lon, timezone: TZ,
    hourly: hourly.join(','),
    daily: 'et0_fao_evapotranspiration,precipitation_sum,temperature_2m_max,temperature_2m_min,temperature_2m_mean',
    past_days: '14', forecast_days: '16',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const j = await res.json();
  if (!j.hourly?.time?.length || !j.daily?.time?.length) throw new Error('Ni podatkov');
  const t0 = j.hourly.time[0];
  const start = zonedMs(t0.slice(0, 10), Number(t0.slice(11, 13)));
  const times = j.hourly.time.map((_, i) => start + i * HOUR);
  const hours = {};
  for (const k of hourly) hours[k] = (j.hourly[k] ?? []).map(num);
  const daily = j.daily.time.map((key, i) => ({
    key, p: num(j.daily.precipitation_sum[i]), et0: num(j.daily.et0_fao_evapotranspiration[i]),
    tmax: num(j.daily.temperature_2m_max[i]), tmin: num(j.daily.temperature_2m_min[i]), tmean: num(j.daily.temperature_2m_mean[i]),
  }));
  return { times, hours, daily, elevation: j.elevation ?? null, fetchedAt: Date.now() };
}

async function fetchAgroArchive(startKey, endKey) {
  const params = new URLSearchParams({
    latitude: STATION.lat, longitude: STATION.lon, timezone: TZ, start_date: startKey, end_date: endKey,
    daily: 'precipitation_sum,et0_fao_evapotranspiration,temperature_2m_max,temperature_2m_min,temperature_2m_mean',
  });
  const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`);
  if (!res.ok) throw new Error(`Historical API HTTP ${res.status}`);
  const j = await res.json();
  if (!j.daily?.time?.length) throw new Error('Ni zgodovinskih podatkov');
  return j.daily.time.map((key, i) => ({
    key, p: num(j.daily.precipitation_sum[i]), et0: num(j.daily.et0_fao_evapotranspiration[i]),
    tmax: num(j.daily.temperature_2m_max[i]), tmin: num(j.daily.temperature_2m_min[i]), tmean: num(j.daily.temperature_2m_mean[i]),
  }));
}

/** Urne meritve postaje [start, end) po koledarskih letih (vsako leto ima svoj list). */
async function fetchStationReadings(start, end) {
  const out = [];
  for (let y = start.getFullYear(); y <= new Date(end - 1).getFullYear(); y++) {
    const a = new Date(Math.max(start, new Date(y, 0, 1).getTime()));
    const b = new Date(Math.min(end, new Date(y + 1, 0, 1).getTime()));
    out.push(...await fetchReadingsRange(a, b, y));
  }
  return out;
}

/**
 * Naloži vse vire; vsak lahko odpove neodvisno (napaka se zabeleži, ostalo deluje).
 * @returns {{now, todayKey, days, forecast, readings, errors, fetchedAt, alerts}}
 */
export async function loadAgro({ force = false } = {}) {
  const now = Date.now();
  const todayKey = localDateKey(now);
  const yesterday = addDays(todayKey, -1);
  const jan1 = `${todayKey.slice(0, 4)}-01-01`;
  const eraStart = jan1 < addDays(todayKey, -92) ? jan1 : addDays(todayKey, -92);
  const stStart = new Date(zonedMs(addDays(todayKey, -92), 0));

  const [fc, era, st, al] = await Promise.allSettled([
    cached('agro-forecast', fetchAgroForecast, force),
    cached(`agro-era-${eraStart}`, () => fetchAgroArchive(eraStart, yesterday), force),
    cached('agro-station', () => fetchStationReadings(stStart, new Date(zonedMs(addDays(todayKey, 1), 0))), force),
    loadAlerts({ force }),
  ]);
  // isti predpomnilnik kot opozorila (brez dodatnega klica)
  const hourlyModels = await cached('forecast', fetchAlertForecast).catch(() => null);
  const errors = {};
  if (fc.status === 'rejected') errors.forecast = fc.reason?.message ?? 'napaka';
  if (era.status === 'rejected') errors.archive = era.reason?.message ?? 'napaka';
  if (st.status === 'rejected') errors.station = st.reason?.message ?? 'napaka';
  if (fc.status === 'rejected' && era.status === 'rejected' && st.status === 'rejected') throw new Error(errors.forecast);

  const readings = st.status === 'fulfilled' ? st.value : [];
  const forecast = fc.status === 'fulfilled' ? fc.value : null;
  const days = mergeDaily({
    era: era.status === 'fulfilled' ? era.value : [],
    forecast: forecast?.daily ?? [],
    station: stationDailyRain(readings),
  }, todayKey);
  return { now, todayKey, yesterday, jan1, days, forecast, readings, errors, fetchedAt: forecast?.fetchedAt ?? now, alerts: al.status === 'fulfilled' ? al.value : null, hourlyModels };
}

/**
 * Dolga dnevna vrsta ERA5 (od 1990, da so tudi 12-mesečna okna z referenčnim koncem 1991 popolna) za SPI/SPEI: samo padavine in ET₀, en klic; naloži se šele ob odprtju zavihka Statistika.
 * Postaja se NE meša v niz (ima podatke šele od 2020 in meri več padavin kot ERA5).
 */
export async function loadAgroClimate({ force = false } = {}) {
  const todayKey = localDateKey(Date.now());
  const endKey = addDays(todayKey, -1);
  return cached('agro-climate', async () => {
    const params = new URLSearchParams({
      latitude: STATION.lat, longitude: STATION.lon, timezone: TZ, start_date: '1990-01-01', end_date: endKey,
      daily: 'precipitation_sum,et0_fao_evapotranspiration',
    });
    const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`);
    if (res.status === 429) throw new Error('Open-Meteo: začasna omejitev zahtevkov, poskusite čez minuto');
    if (!res.ok) throw new Error(`Historical API HTTP ${res.status}`);
    const j = await res.json();
    if (!j.daily?.time?.length) throw new Error('Ni zgodovinskih podatkov');
    const days = j.daily.time.map((key, i) => ({ key, p: num(j.daily.precipitation_sum[i]), et0: num(j.daily.et0_fao_evapotranspiration[i]) }));
    return { days, todayKey, endKey, fetchedAt: Date.now() };
  }, force);
}
