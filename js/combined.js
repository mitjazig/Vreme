/**
 * Kombinirana napoved IKOPER43 – čiste funkcije (brez DOM-a in omrežja).
 * Faza 6A: enostavno povprečje razpoložljivih modelov (uteži še niso izračunane iz zgodovinske uspešnosti).
 * Razpon med modeli ni statistični interval zaupanja. Soglasje ni verjetnost.
 */
import { COMBINED } from './combined-config.js';
import { localDateKey } from './alerts-engine.js';

const ok = (v) => v != null && Number.isFinite(v);
const HOUR = 3600_000;

/** Kategorija soglasja za razpon `range` pri parametru `param`. */
export function agreementCategory(range, param = 'temp') {
  const lim = COMBINED.agreement[param].limits;
  for (let i = 0; i < lim.length; i++) if (range <= lim[i]) return { index: i, label: COMBINED.categories[i] };
  return { index: lim.length, label: COMBINED.categories[lim.length] };
}

/** Enake uteži v % (vsota = 100). */
export function equalWeights(names) {
  const w = {};
  names.forEach((n) => { w[n] = 100 / names.length; });
  return w;
}

/** Kombinacija ene ure: models = {ime: vrednost|null}. */
export function combineValues(values) {
  const names = Object.keys(values).filter((k) => ok(values[k]));
  if (!names.length) return null;
  const vals = names.map((k) => values[k]);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const multi = names.length >= 2;
  return {
    value: multi ? mean : vals[0],
    min, max, range: max - min,
    n: names.length, names, multi,
    method: multi ? 'povprečje' : 'en model',
    weights: equalWeights(names),
    agreement: multi ? agreementCategory(max - min) : null,
  };
}

/**
 * Urna kombinirana vrsta.
 * @param {{times:number[], models:Object<string,Array<number|null>>}} input
 */
export function combineHourly({ times, models }) {
  const names = Object.keys(models);
  return times.map((t, i) => {
    const values = {};
    for (const n of names) values[n] = models[n]?.[i] ?? null;
    return { t, values, ...(combineValues(values) ?? { value: null, n: 0, names: [], multi: false, method: 'ni podatkov', weights: {}, agreement: null }) };
  });
}

/** Konec veljavnega horizonta posameznega modela (zadnja ura z vrednostjo) ali null. */
export function modelHorizons(times, models) {
  const out = {};
  for (const [n, arr] of Object.entries(models)) {
    let last = null;
    for (let i = arr.length - 1; i >= 0; i--) if (ok(arr[i])) { last = times[i]; break; }
    out[n] = last;
  }
  return out;
}

/**
 * Dnevna napoved (lokalni koledarski dan Europe/Ljubljana): ekstremi vsakega modela, nato povprečje
 * ekstremov modelov (model štejemo samo ob ≥ 80 % veljavnih ur dneva). Min/max/razpon med modeli.
 */
export function combineDaily({ times, models }, { fromKey, days = COMBINED.days } = {}) {
  const byDay = new Map();
  times.forEach((t, i) => {
    const k = localDateKey(t);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(i);
  });
  const keys = [...byDay.keys()].sort().filter((k) => !fromKey || k >= fromKey).slice(0, days);
  return keys.map((key) => {
    const idx = byDay.get(key);
    const per = {};
    for (const [n, arr] of Object.entries(models)) {
      const v = idx.map((i) => arr[i]).filter(ok);
      if (v.length >= COMBINED.dayCoverage * idx.length) per[n] = { tmax: Math.max(...v), tmin: Math.min(...v) };
    }
    const names = Object.keys(per);
    const maxes = names.map((n) => per[n].tmax);
    const mins = names.map((n) => per[n].tmin);
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const multi = names.length >= 2;
    return {
      key, t: times[idx[0]], hours: idx.length, per, n: names.length, names, multi,
      tmax: names.length ? (multi ? avg(maxes) : maxes[0]) : null,
      tmin: names.length ? (multi ? avg(mins) : mins[0]) : null,
      tmaxMin: names.length ? Math.min(...maxes) : null,
      tmaxMax: names.length ? Math.max(...maxes) : null,
      tminMin: names.length ? Math.min(...mins) : null,
      tminMax: names.length ? Math.max(...mins) : null,
      agreement: multi ? agreementCategory(Math.max(...maxes) - Math.min(...maxes)) : null,
      weights: equalWeights(names),
    };
  });
}

/** Zastarelost podatkov (ms od zadnje osvežitve). */
export function isStale(fetchedAt, now = Date.now()) {
  return !fetchedAt || now - fetchedAt > COMBINED.stale_after_min * 60_000;
}

/** Ura najbližja `now` (zadnja ura ≤ now). */
export function currentHour(hours, now = Date.now()) {
  let best = null;
  for (const h of hours) if (h.t <= now && now < h.t + HOUR) best = h;
  return best;
}
