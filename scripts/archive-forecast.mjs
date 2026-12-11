/**
 * Arhiviranje napovedi (verifikacija, faza A). Zagon: node scripts/archive-forecast.mjs <mapa-arhiva>
 * Poganja ga .github/workflows/archive.yml; zapiše en posnetek napovedi, preden napovedani čas nastopi.
 * Vir: Open-Meteo (CC BY 4.0).
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOUR = 3600_000;
export const LAT = 45.469639; // IKOPER43, kot v js/forecast.js
export const LON = 13.971358;
export const MAX_LEAD_H = 168;

/** model → domene Open-Meteo, iz katerih je sestavljen (za čas zagona) */
export const MODELS = {
  ecmwf_ifs025: ['ecmwf_ifs025'],
  icon_seamless: ['dwd_icon_d2', 'dwd_icon_eu', 'dwd_icon'],
  gfs_seamless: ['ncep_gfs013', 'ncep_gfs025'],
};
/** ključ v arhivu → spremenljivka API */
export const VARS = {
  temp: 'temperature_2m',      // °C
  rh: 'relative_humidity_2m',  // %
  pmsl: 'pressure_msl',        // hPa
  wind: 'wind_speed_10m',      // m/s
  gust: 'wind_gusts_10m',      // m/s
  dir: 'wind_direction_10m',   // °
  precip: 'precipitation',     // mm v uri PRED časom veljavnosti
};

const iso = (ms) => new Date(ms).toISOString().replace(/:\d\d\.\d{3}Z$/, 'Z');

/**
 * Sestavi posnetek iz odgovora API-ja. Obdrži samo ure, katerih CELOTEN interval je po času pridobitve
 * (padavine ob uri t veljajo za t−1h..t), in največ MAX_LEAD_H ur vnaprej.
 * @param {object} hourly – `hourly` iz Open-Meteo (timezone=UTC)
 * @param {number} fetchedAt – ms
 * @param {Record<string, Record<string, number|null>>} runs – model → domena → čas zagona (ms)
 */
export function buildSnapshot(hourly, fetchedAt, runs) {
  const times = (hourly?.time ?? []).map((t) => Date.parse(`${t}Z`));
  const keep = times
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t - HOUR >= fetchedAt && t - fetchedAt <= MAX_LEAD_H * HOUR);
  if (!keep.length) throw new Error('Napoved ne vsebuje prihodnjih ur');
  if (keep.some((k, n) => n && k.t - keep[n - 1].t !== HOUR)) throw new Error('Časovna vrsta ni urna');

  const models = {};
  for (const id of Object.keys(MODELS)) {
    const values = {};
    for (const [key, api] of Object.entries(VARS)) {
      const src = hourly[`${api}_${id}`];
      const out = keep.map(({ i }) => (Number.isFinite(src?.[i]) ? src[i] : null));
      if (out.some((v) => v != null)) values[key] = out; // manjkajoč parameter se ne zapiše
    }
    if (!Object.keys(values).length) continue;
    const r = {};
    for (const d of MODELS[id]) r[d] = runs?.[id]?.[d] != null ? iso(runs[id][d]) : null;
    models[id] = { runs: r, ...values };
  }
  if (!Object.keys(models).length) throw new Error('Noben model nima podatkov');
  return { schema: 1, fetchedAt: iso(fetchedAt), start: iso(keep[0].t), hours: keep.length, models };
}

const runsOf = (snap) => Object.fromEntries(Object.entries(snap.models).map(([id, m]) => [id, m.runs]));

/**
 * Ali je posnetek dvojnik zadnjega: isti modeli iz istih zagonov. Če kateri čas zagona ni znan,
 * dvojnika ne moremo dokazati, zato zavrnemo samo posnetek, mlajši od ene ure.
 */
export function isDuplicate(last, snap) {
  if (!last) return false;
  const runs = runsOf(snap);
  const known = Object.values(runs).every((r) => Object.values(r).every((v) => v != null));
  if (!known) return Date.parse(snap.fetchedAt) - Date.parse(last.fetchedAt) < HOUR;
  return JSON.stringify(last.runs) === JSON.stringify(runs);
}

/** Zapiše posnetek in dopolni index.json. Obstoječih datotek nikoli ne prepiše. */
export function writeSnapshot(dir, snap) {
  const indexPath = join(dir, 'archive', 'index.json');
  const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : { schema: 1, snapshots: [] };
  if (isDuplicate(index.snapshots.at(-1), snap)) return null;
  const stamp = snap.fetchedAt.slice(0, 16).replace(':', ''); // 2026-12-11T0823
  const file = `archive/${stamp.slice(0, 4)}/${stamp.slice(5, 7)}/${stamp}.json`;
  const path = join(dir, file);
  if (existsSync(path)) return null;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(snap)}\n`);
  index.snapshots.push({ file, fetchedAt: snap.fetchedAt, runs: runsOf(snap) });
  writeFileSync(indexPath, `${JSON.stringify(index)}\n`);
  return file;
}

async function getJson(url, tries = 3) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (n >= tries) throw new Error(`${new URL(url).pathname}: ${e.message}`);
      await new Promise((r) => setTimeout(r, n * 20_000));
    }
  }
}

async function fetchRuns() {
  const out = {};
  for (const [id, domains] of Object.entries(MODELS)) {
    out[id] = {};
    for (const d of domains) {
      try {
        const meta = await getJson(`https://api.open-meteo.com/data/${d}/static/meta.json`, 2);
        out[id][d] = Number.isFinite(meta.last_run_initialisation_time) ? meta.last_run_initialisation_time * 1000 : null;
      } catch (e) {
        console.warn(`Čas zagona za ${d} ni na voljo (${e.message})`);
        out[id][d] = null;
      }
    }
  }
  return out;
}

async function main(dir) {
  const runs = await fetchRuns();
  const params = new URLSearchParams({
    latitude: LAT,
    longitude: LON,
    models: Object.keys(MODELS).join(','),
    hourly: Object.values(VARS).join(','),
    wind_speed_unit: 'ms',
    timezone: 'UTC',
    forecast_hours: String(MAX_LEAD_H + 2),
  });
  const json = await getJson(`https://api.open-meteo.com/v1/forecast?${params}`);
  const snap = { ...buildSnapshot(json.hourly, Date.now(), runs), elevation: json.elevation };
  const file = writeSnapshot(dir, snap);
  console.log(file ? `Shranjeno: ${file} (${snap.hours} ur, modeli: ${Object.keys(snap.models).join(', ')})` : 'Ni novega zagona modelov – nič za shraniti.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error('Uporaba: node scripts/archive-forecast.mjs <mapa-arhiva>'); process.exit(1); }
  main(dir).catch((e) => { console.error(e.message); process.exit(1); });
}
