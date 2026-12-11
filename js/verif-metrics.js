/**
 * Verifikacija modelov – čiste funkcije brez DOM-a in omrežja. Napaka = napoved − meritev, časi v UTC (ms).
 * Manjkajoča vrednost je null in se nikoli ne šteje kot 0.
 */
import { computeStats, commonPairs } from './verification.js';
import { localDateKey, zonedMs } from './alerts-engine.js';
import { addDays } from './agro-water.js';
import { PARAMS, HORIZONS, API_VARS, LIMITS } from './verif-config.js';

const HOUR = 3600_000;
const ok = (v) => v != null && Number.isFinite(v);
const horizonById = (id) => HORIZONS.find((h) => h.id === id);

/* ---------- meritve postaje ---------- */

const STATION_FIELDS = { temp: 'temp', rh: 'humidity', pmsl: 'pressure', wind: 'windSpeed', gust: 'windGust', dir: 'windDir' };

/**
 * Meritve → Map(polna ura → {temp, rh, pmsl, wind, gust, dir}). Postaja ima en odčitek na uro;
 * odčitek spada v najbližjo uro (±30 min), ob več odčitkih velja časovno najbližji.
 * @param {Array<{time: Date}>} readings – `time` mora biti pravi trenutek (UTC)
 */
export function stationHourly(readings) {
  const out = new Map();
  const dist = new Map();
  for (const r of readings ?? []) {
    const t = r.time?.getTime?.();
    if (!Number.isFinite(t)) continue;
    const hour = Math.round(t / HOUR) * HOUR;
    const d = Math.abs(t - hour);
    if (dist.has(hour) && dist.get(hour) <= d) continue;
    dist.set(hour, d);
    out.set(hour, Object.fromEntries(Object.entries(STATION_FIELDS).map(([k, f]) => [k, ok(r[f]) ? r[f] : null])));
  }
  return out;
}

const dayHours = (key) => Math.round((zonedMs(addDays(key, 1)) - zonedMs(key)) / HOUR);

/**
 * Dnevna količina padavin (lokalni dan) iz dnevnega seštevka postaje (precipTotal).
 * Dan velja le ob zadostnem številu odčitkov IN odčitku po 22. uri, sicer je vsota lahko prenizka.
 * @returns {Map<string, number>}
 */
export function stationDailyRain(readings) {
  const days = new Map();
  for (const r of readings ?? []) {
    const t = r.time?.getTime?.();
    if (!Number.isFinite(t) || !ok(r.precipTotal)) continue;
    const key = localDateKey(t);
    const d = days.get(key) ?? { hours: new Set(), max: 0, late: false };
    d.hours.add(Math.floor(t / HOUR));
    d.max = Math.max(d.max, r.precipTotal);
    if (t >= zonedMs(key, 22)) d.late = true;
    days.set(key, d);
  }
  const out = new Map();
  for (const [key, d] of days) {
    if (d.late && d.hours.size >= dayHours(key) * LIMITS.dayCoverage) out.set(key, d.max);
  }
  return out;
}

/* ---------- napovedi ---------- */

/** Open-Meteo Previous Runs (`hourly`, timezone=UTC) → Map(ura → vrednosti) za en model in horizont. */
export function previousRunsSeries(hourly, modelId, horizonId) {
  const { prevDay } = horizonById(horizonId);
  const suffix = prevDay ? `_previous_day${prevDay}` : '';
  const out = new Map();
  (hourly?.time ?? []).forEach((iso, i) => {
    const v = {};
    for (const [k, api] of Object.entries(API_VARS)) {
      const x = hourly[`${api}${suffix}_${modelId}`]?.[i];
      if (ok(x)) v[k] = x;
    }
    if (Object.keys(v).length) out.set(Date.parse(`${iso}Z`), v);
  });
  return out;
}

/**
 * Lasten arhiv → Map(ura → vrednosti). Upošteva samo napovedi s horizontom v izbranem razredu;
 * če isto uro pokriva več posnetkov, velja najnovejši (vsaka ura šteje enkrat).
 */
export function archiveSeries(snapshots, modelId, horizonId) {
  const { from, to } = horizonById(horizonId);
  const out = new Map();
  const sorted = [...(snapshots ?? [])].sort((a, b) => Date.parse(a.fetchedAt) - Date.parse(b.fetchedAt));
  for (const s of sorted) {
    const m = s.models?.[modelId];
    if (!m) continue;
    const fetched = Date.parse(s.fetchedAt);
    const start = Date.parse(s.start);
    for (let i = 0; i < s.hours; i++) {
      const t = start + i * HOUR;
      const lead = (t - fetched) / HOUR;
      if (lead <= from || lead > to) continue;
      const v = {};
      for (const k of Object.keys(API_VARS)) if (ok(m[k]?.[i])) v[k] = m[k][i];
      if (Object.keys(v).length) out.set(t, v);
    }
  }
  return out;
}

/* ---------- metrike ---------- */

/** Razlika kotov v (−180, 180]: pozitivna = napoved zasukana v smeri urnega kazalca. */
export function angleDiff(fc, obs) {
  const d = (((fc - obs) % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

/** Krožna statistika smeri: MAE in RMSE kota, srednji (vektorski) odklon, največja napaka, delež v toleranci. */
export function directionStats(pairs, possible, tolerances) {
  const errs = pairs.map((p) => angleDiff(p.fc, p.obs));
  const base = computeStats(errs.map((e) => ({ fc: e, obs: 0 })), possible, tolerances);
  if (!base.n) return base;
  const rad = Math.PI / 180;
  const s = errs.reduce((a, e) => a + Math.sin(e * rad), 0) / base.n;
  const c = errs.reduce((a, e) => a + Math.cos(e * rad), 0) / base.n;
  // ob razpršenih napakah srednji odklon nima pomena
  return { ...base, bias: Math.hypot(s, c) < 0.2 ? null : Math.atan2(s, c) / rad };
}

/** Pojav padavin: zadetki, zgrešeni, lažni alarmi; POD, FAR, CSI (null, kadar ni opredeljen). */
export function eventStats(pairs, possible, threshold) {
  let hits = 0; let misses = 0; let falseAlarms = 0; let correctNegatives = 0;
  for (const p of pairs) {
    const o = p.obs >= threshold;
    const f = p.fc >= threshold;
    if (o && f) hits += 1;
    else if (o) misses += 1;
    else if (f) falseAlarms += 1;
    else correctNegatives += 1;
  }
  const ratio = (a, b) => (b > 0 ? a / b : null);
  return {
    n: pairs.length, hits, misses, falseAlarms, correctNegatives,
    events: hits + misses,
    pod: ratio(hits, hits + misses),
    far: ratio(falseAlarms, hits + falseAlarms),
    csi: ratio(hits, hits + misses + falseAlarms),
    coverage: possible > 0 ? Math.min(1, pairs.length / possible) : 0,
  };
}

/* ---------- usklajevanje ---------- */

function hourlyPairs(p, obs, series, start, end) {
  const out = [];
  for (const [t, v] of series) {
    if (t < start || t >= end) continue;
    const o = obs.get(t);
    if (!o || !ok(o[p.field]) || !ok(v[p.field])) continue;
    // smer vetra ob brezvetrju ni opredeljena
    if (p.kind === 'direction' && !(o.wind >= p.minWind)) continue;
    out.push({ t, obs: o[p.field], fc: v[p.field] });
  }
  return out.sort((a, b) => a.t - b.t);
}

function groupByDay(pairs) {
  const days = new Map();
  for (const x of pairs) {
    const key = localDateKey(x.t);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(x);
  }
  return days;
}

/** Dnevni ekstrem meritve in napovedi iz ISTIH ur. */
function extremePairs(p, hourly) {
  const pick = (a) => (p.agg === 'max' ? Math.max(...a) : Math.min(...a));
  return [...groupByDay(hourly)]
    .filter(([key, h]) => h.length >= dayHours(key) * LIMITS.dayCoverage)
    .map(([key, h]) => ({ t: key, obs: pick(h.map((x) => x.obs)), fc: pick(h.map((x) => x.fc)) }));
}

/** Dnevna vsota napovedi: ura t pomeni padavine v (t−1h, t]; potrebne so vse ure dneva. */
function rainPairs(obsRain, series, start, end) {
  const out = [];
  for (const [key, obs] of obsRain) {
    const a = zonedMs(key);
    const b = zonedMs(addDays(key, 1));
    if (a < start || b > end) continue;
    let sum = 0;
    let complete = true;
    for (let t = a + HOUR; t <= b; t += HOUR) {
      const v = series.get(t)?.precip;
      if (!ok(v)) { complete = false; break; }
      sum += v;
    }
    if (complete) out.push({ t: key, obs, fc: Math.round(sum * 100) / 100 });
  }
  return out.sort((x, y) => (x.t < y.t ? -1 : 1));
}

/**
 * Lestvica za en parameter. Pri pojavu padavin odloča CSI (višje je boljše), sicer MAE (nižje je boljše).
 * `best` je null, kadar je podatkov premalo ali sta prva modela praktično enaka.
 */
export function rank(paramId, stats) {
  const p = PARAMS[paramId];
  const event = p.kind === 'rainEvent';
  const daily = event || p.kind === 'dailyRain' || p.kind === 'dailyExtreme';
  const score = (s) => (event ? s.csi : s.mae);
  const rows = Object.entries(stats)
    .map(([id, s]) => ({ id, ...s }))
    .filter((r) => r.n > 0 && score(r) != null)
    .sort((a, b) => (event ? b.csi - a.csi : a.mae - b.mae));
  let reason = null;
  if (rows.length < 2) reason = 'models';
  else if (rows.some((r) => r.n < (daily ? LIMITS.minDays : LIMITS.minHours))) reason = 'count';
  else if (rows.some((r) => r.coverage < LIMITS.minCoverage)) reason = 'coverage';
  else if (event && rows.some((r) => r.events < LIMITS.minEvents)) reason = 'events';
  const tie = !reason && Math.abs(score(rows[1]) - score(rows[0])) < p.tie;
  return { rows, enough: !reason, reason, tie, best: !reason && !tie ? rows[0].id : null };
}

/**
 * Celotna analiza enega parametra za obdobje [start, end) – vsi modeli na skupnem naboru.
 * @param {{ param: string, obs: Map, obsRain: Map, series: Record<string, Map>, start: number, end: number }} input
 * Pokritost smeri vetra je delež vseh ur, zato je ob pogostem brezvetrju nizka.
 */
export function analyze({ param, obs, obsRain, series, start, end }) {
  const p = PARAMS[param];
  const rain = p.kind === 'dailyRain' || p.kind === 'rainEvent';
  const daily = rain || p.kind === 'dailyExtreme';
  let pairs = Object.fromEntries(Object.entries(series).map(([id, s]) => [
    id, rain ? rainPairs(obsRain, s, start, end) : hourlyPairs(p, obs, s, start, end),
  ]));
  if (p.kind === 'dailyExtreme') {
    // najprej skupne ure, šele nato dnevni ekstremi
    const shared = commonPairs(pairs);
    pairs = Object.fromEntries(Object.keys(pairs).map((id) => [id, extremePairs(p, shared.common[id] ?? [])]));
  }
  const { common, excluded, hours: count } = commonPairs(pairs);
  const possible = Math.round((end - start) / (daily ? 24 * HOUR : HOUR));
  const stats = {};
  for (const [id, list] of Object.entries(common)) {
    if (p.kind === 'direction') stats[id] = directionStats(list, possible, p.tolerances);
    else if (p.kind === 'rainEvent') stats[id] = eventStats(list, possible, p.threshold);
    else stats[id] = computeStats(list, possible, p.tolerances);
  }
  return { param, pairs: common, stats, rank: rank(param, stats), excluded, count, possible, daily };
}
