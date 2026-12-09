/**
 * Vodna bilanca, padavine in sušna obdobja – čiste funkcije (brez DOM-a in omrežja).
 * Klimatska vodna bilanca = padavine − referenčna evapotranspiracija ET₀. NI popolna vodna bilanca parcele
 * (brez zaloge vode v tleh, koreninskega sistema, odtoka in namakanja) in ni razglasitev suše.
 */
import { AGRO } from './agro-config.js';
import { localDateKey } from './alerts-engine.js';

const ok = (v) => v != null && Number.isFinite(v);
const DAY = 86_400_000;

/** Dan YYYY-MM-DD ± n dni (koledarsko, brez težav s poletnim časom). */
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * DAY);
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  const p = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / DAY);
}

/**
 * Dnevne padavine iz urnih meritev postaje: najvišja vrednost `precipTotal` v lokalnem dnevu
 * (števec se ponastavi ob polnoči). Dan je »popoln«, če ima dovolj urnih zapisov z vrednostjo.
 * @param {Array<{time: Date, precipTotal: number|null}>} readings
 * @returns {Map<string,{mm:number,n:number,complete:boolean}>}
 */
export function stationDailyRain(readings) {
  const by = new Map();
  for (const r of readings ?? []) {
    if (!(r.time instanceof Date) || !ok(r.precipTotal)) continue;
    const k = localDateKey(r.time.getTime());
    const o = by.get(k) ?? { mm: 0, n: 0 };
    o.mm = Math.max(o.mm, r.precipTotal);
    o.n += 1;
    by.set(k, o);
  }
  for (const o of by.values()) o.complete = o.n >= AGRO.stationMinReadings;
  return by;
}

/**
 * Padavine v zadnjih `hours` urah iz števca `precipTotal`: vsota pozitivnih prirastkov;
 * padec števca (ponastavitev ob polnoči) pomeni, da je nova vrednost nabranih padavin od polnoči.
 */
export function rainLastHours(readings, now, hours = 24) {
  const rs = (readings ?? []).filter((r) => r.time instanceof Date && ok(r.precipTotal)).sort((a, b) => a.time - b.time);
  const from = now - hours * 3600_000;
  let sum = 0;
  let n = 0;
  for (let i = 1; i < rs.length; i++) {
    const t = rs[i].time.getTime();
    if (t <= from || t > now) continue;
    const d = rs[i].precipTotal - rs[i - 1].precipTotal;
    sum += d >= 0 ? d : rs[i].precipTotal;
    n += 1;
  }
  return { mm: sum, intervals: n, enough: n >= hours * 0.7 };
}

/**
 * Združi dnevne vrednosti iz več virov v eno vrsto.
 * Padavine: meritev postaje (popoln dan) → reanaliza → napoved; ET₀: reanaliza → napoved.
 * @param {{era?:Array, forecast?:Array, station?:Map}} src  era/forecast: [{key,p,et0,tmax,tmin,tmean}]
 */
export function mergeDaily({ era = [], forecast = [], station = new Map() }, todayKey) {
  const eraBy = new Map(era.map((d) => [d.key, d]));
  const fcBy = new Map(forecast.map((d) => [d.key, d]));
  const keys = [...new Set([...eraBy.keys(), ...fcBy.keys()])].sort();
  return keys.map((key) => {
    const e = eraBy.get(key);
    const f = fcBy.get(key);
    const s = station.get(key);
    let p = null; let pSrc = null;
    if (s && (s.complete || (key === todayKey && s.n > 0))) { p = s.mm; pSrc = 'station'; }
    else if (e && ok(e.p)) { p = e.p; pSrc = 'reanalysis'; }
    else if (f && ok(f.p)) { p = f.p; pSrc = 'model'; }
    let et0 = null; let et0Src = null;
    if (e && ok(e.et0)) { et0 = e.et0; et0Src = 'reanalysis'; }
    else if (f && ok(f.et0)) { et0 = f.et0; et0Src = 'model'; }
    const pick = (field) => (e && ok(e[field]) ? e[field] : f && ok(f[field]) ? f[field] : null);
    return { key, p, pSrc, et0, et0Src, tmax: pick('tmax'), tmin: pick('tmin'), tmean: pick('tmean'), future: key > todayKey };
  });
}

/** Dnevi v obdobju [endKey − n + 1, endKey]. */
export function periodDays(days, endKey, n) {
  const startKey = addDays(endKey, -(n - 1));
  return days.filter((d) => d.key >= startKey && d.key <= endKey);
}

/** Vsota polja v obdobju; `coverage` = delež dni z vrednostjo, `enough` ≥ minCoverage. */
export function sumPeriod(days, endKey, n, field) {
  const w = periodDays(days, endKey, n);
  const vals = w.map((d) => d[field]).filter(ok);
  const coverage = vals.length / n;
  return { value: vals.reduce((a, b) => a + b, 0), n, have: vals.length, coverage, enough: coverage >= AGRO.minCoverage };
}

/** Klimatska vodna bilanca P − ET₀ za obdobje (samo dnevi, kjer imamo oboje). */
export function waterBalance(days, endKey, n) {
  const w = periodDays(days, endKey, n).filter((d) => ok(d.p) && ok(d.et0));
  const coverage = w.length / n;
  const p = w.reduce((a, d) => a + d.p, 0);
  const et0 = w.reduce((a, d) => a + d.et0, 0);
  const srcs = new Set(w.map((d) => d.pSrc));
  return { p, et0, balance: p - et0, n, have: w.length, coverage, enough: coverage >= AGRO.minCoverage, pFromStation: srcs.size === 1 && srcs.has('station'), pSources: [...srcs] };
}

/** Kumulativna bilanca po dnevih od `fromKey`. */
export function cumulativeBalance(days, fromKey, toKey) {
  let acc = 0;
  const out = [];
  for (const d of days) {
    if (d.key < fromKey || d.key > toKey) continue;
    if (ok(d.p) && ok(d.et0)) acc += d.p - d.et0;
    out.push({ key: d.key, value: acc, missing: !(ok(d.p) && ok(d.et0)) });
  }
  return out;
}

/** Mesečne bilance (P, ET₀, P − ET₀) za koledarske mesece; mesec ni popoln, če manjkajo dnevi. */
export function monthlyBalance(days, todayKey) {
  const by = new Map();
  for (const d of days) {
    if (d.future) continue;
    const m = d.key.slice(0, 7);
    const o = by.get(m) ?? { month: m, p: 0, et0: 0, have: 0, total: 0 };
    o.total += 1;
    if (ok(d.p) && ok(d.et0)) { o.p += d.p; o.et0 += d.et0; o.have += 1; }
    by.set(m, o);
  }
  return [...by.values()].map((o) => ({ ...o, balance: o.p - o.et0, partial: o.month === todayKey.slice(0, 7), enough: o.have / o.total >= AGRO.minCoverage }));
}

/**
 * Sušno obdobje: zaporedni dnevi (do vključno `endKey`, običajno včeraj) z manj kot AGRO.dryDayMm padavin.
 * Dan brez podatka prekine štetje (ne predpostavljamo suhega vremena). `longest` = najdaljše v oknu `lookback`.
 */
export function dryStreak(days, endKey, lookback = 90) {
  const by = new Map(days.map((d) => [d.key, d]));
  let current = 0;
  let unknown = false;
  for (let k = endKey; ; k = addDays(k, -1)) {
    const d = by.get(k);
    if (!d || !ok(d.p)) { unknown = true; break; }
    if (d.p >= AGRO.dryDayMm) break;
    current += 1;
    if (current > 400) break;
  }
  let longest = 0; let run = 0;
  for (let i = lookback - 1; i >= 0; i--) {
    const d = by.get(addDays(endKey, -i));
    if (d && ok(d.p) && d.p < AGRO.dryDayMm) { run += 1; longest = Math.max(longest, run); } else run = 0;
  }
  return { current, longest, endedByMissing: unknown };
}

/** Napovedane padavine v naslednjih n dneh (od dneva po `todayKey`). */
export function forecastRain(days, todayKey, n) {
  const w = days.filter((d) => d.key > todayKey && d.key <= addDays(todayKey, n));
  const vals = w.map((d) => d.p).filter(ok);
  return { value: vals.reduce((a, b) => a + b, 0), have: vals.length, n };
}
