/**
 * Vinogradništvo (9C-2) – čiste funkcije. Opisujejo VREME; razvojne faze trte, okužb ali poškodb ne
 * ugotavljajo in nasvetov za varstvo rastlin ne dajejo.
 */
import { localDateKey } from './alerts-engine.js';
import { addDays } from './agro-water.js';
import { gddSeries } from './agro-gdd.js';

const HOUR = 3600_000;
const ok = (v) => v != null && Number.isFinite(v);

/* ---------- toplota v sezoni ---------- */

/** Huglin: 1. 4.–30. 9., Σ max(0, ((Tpovp − 10) + (Tmax − 10)) / 2) · k; k = 1,04 za 44–46° s. š. */
export const HUGLIN_K = 1.04;
/** Winkler: 1. 4.–31. 10., baza 10 °C. Zgornje meje razredov I–IV v °C·dan (preračun iz 2500–4000 °F·dan). */
export const WINKLER_LIMITS = [1389, 1667, 1944, 2222];
export const winklerRegion = (total) => ['I', 'II', 'III', 'IV', 'V'][WINKLER_LIMITS.filter((l) => total > l).length];

/**
 * Stanje indeksa za tekoče leto. `status`: before | running | done.
 * `complete` = imamo vsaj 95 % dni (sicer je vsota prenizka).
 */
function season(todayKey, endMd) {
  const year = todayKey.slice(0, 4);
  const from = `${year}-04-01`;
  const end = `${year}-${endMd}`;
  const yesterday = addDays(todayKey, -1);
  if (yesterday < from) return { status: 'before', from, end };
  const to = yesterday < end ? yesterday : end;
  const expected = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  return { status: yesterday < end ? 'running' : 'done', from, to, end, expected };
}

export function winkler(days, todayKey) {
  const s = season(todayKey, '10-31');
  if (s.status === 'before') return s;
  const g = gddSeries(days, 10, s.from, s.to);
  const complete = g.days - g.missing >= s.expected * 0.95;
  return { ...s, total: g.total, complete, region: s.status === 'done' && complete ? winklerRegion(g.total) : null };
}

export function huglin(days, todayKey) {
  const s = season(todayKey, '09-30');
  if (s.status === 'before') return s;
  let total = 0; let have = 0;
  for (const d of days) {
    if (d.key < s.from || d.key > s.to || d.future || !ok(d.tmax) || !ok(d.tmean)) continue;
    have += 1;
    total += Math.max(0, (d.tmean - 10 + (d.tmax - 10)) / 2) * HUGLIN_K;
  }
  return { ...s, total, complete: have >= s.expected * 0.95 };
}

/* ---------- razmere za bolezni (urni podatki [{t, temp, rh, precip}]) ---------- */

/** Rastna sezona, v kateri kartice o boleznih sploh imajo smisel. */
export const inSeason = (todayKey) => { const m = Number(todayKey.slice(5, 7)); return m >= 4 && m <= 10; };

/**
 * Peronospora, vremenski del pravila »3×10«: v 48 urah vsaj 10 mm dežja in temperatura ves čas vsaj 10 °C.
 * (Tretji pogoj, poganjki ≥ 10 cm, potrdi uporabnik.) Vrne dni, ko se je okno s pogoji zaključilo.
 */
export function downyDays(hours, { windowH = 48, rainMm = 10, minTemp = 10 } = {}) {
  const out = new Set();
  for (let i = windowH - 1; i < hours.length; i++) {
    const w = hours.slice(i - windowH + 1, i + 1);
    if (w.at(-1).t - w[0].t !== (windowH - 1) * HOUR) continue;
    if (w.some((h) => !ok(h.temp) || !ok(h.precip) || h.temp < minTemp)) continue;
    if (w.reduce((s, h) => s + h.precip, 0) >= rainMm) out.add(localDateKey(w.at(-1).t));
  }
  return [...out].sort();
}

function longestRun(list, test) {
  let best = 0; let run = 0; let prev = null;
  for (const h of list) {
    run = test(h) ? (prev != null && h.t - prev === HOUR ? run + 1 : 1) : 0;
    prev = test(h) ? h.t : null;
    if (run > best) best = run;
  }
  return best;
}

/**
 * Oidij, temperaturni pogoj (UC IPM): dan z vsaj 6 zaporednimi urami med 21 in 30 °C.
 * @returns {{ count: number, have: number }} med dnevi [fromKey, toKey] z vsaj 20 urami podatkov
 */
export function powderyDays(hours, fromKey, toKey) {
  const byDay = new Map();
  for (const h of hours) {
    const k = localDateKey(h.t);
    if (k < fromKey || k > toKey || !ok(h.temp)) continue;
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(h);
  }
  const full = [...byDay.values()].filter((d) => d.length >= 20);
  return { count: full.filter((d) => longestRun(d, (h) => h.temp >= 21 && h.temp <= 30) >= 6).length, have: full.length };
}

/** Botritis, NADOMESTEK za omočenost: ure pri 15–20 °C z dežjem ali vlago ≥ 90 %. */
export function botrytisHours(hours, fromKey, toKey) {
  const w = hours.filter((h) => { const k = localDateKey(h.t); return k >= fromKey && k <= toKey && ok(h.temp) && ok(h.rh) && ok(h.precip); });
  const wet = (h) => h.temp >= 15 && h.temp <= 20 && (h.rh >= 90 || h.precip > 0);
  return { total: w.filter(wet).length, longest: longestRun(w, wet), have: w.length };
}

/** Okna za opravila (pravila portala); izračun je skupen z oljko (taskWindows). */
export const VINE_TASKS = [
  { id: 'harvest', label: 'Trgatev', maxGust: 50, minTemp: 5, maxTemp: 30, dryBefore: 6, text: 'brez dežja, tudi 6 ur pred tem (suho grozdje), 5–30 °C, sunki pod 50 km/h' },
  { id: 'prune', label: 'Rez', maxGust: 40, minTemp: 0, maxTemp: 32, dryBefore: 0, text: 'brez dežja, vsaj 0 °C, sunki pod 40 km/h' },
  { id: 'work', label: 'Delo v vinogradu', maxGust: 50, minTemp: 0, maxTemp: 32, dryBefore: 0, text: 'brez dežja, 0–32 °C, sunki pod 50 km/h' },
];
