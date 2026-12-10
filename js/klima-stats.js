/**
 * Klimatološka statistika – čiste funkcije (brez DOM-a in omrežja).
 * Dan: { key:'YYYY-MM-DD', tmean, tmax, tmin, p }. Manjkajoče = null, nikoli 0.
 * Primerja se vedno isto koledarsko okno istega vira.
 */
import { KLIMA } from './klima-config.js';
import { addDays } from './agro-water.js';

const ok = (v) => v != null && Number.isFinite(v);
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const pad = (n) => String(n).padStart(2, '0');
export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const md = (y, mmdd) => `${y}-${mmdd === '02-29' && !isLeap(y) ? '02-28' : mmdd}`;
export const monthDays = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Odstrani podvojene in neveljavne vrednosti; vrne Map in poročilo. */
export function cleanDays(days) {
  const map = new Map();
  let duplicates = 0; let invalid = 0;
  const check = (v, lo, hi) => {
    if (v == null) return null;
    if (!Number.isFinite(v) || v < lo || v > hi) { invalid += 1; return null; }
    return v;
  };
  for (const d of days) {
    if (map.has(d.key)) { duplicates += 1; continue; }
    const c = { key: d.key, tmean: check(d.tmean, -50, 50), tmax: check(d.tmax, -50, 55), tmin: check(d.tmin, -60, 45), p: check(d.p, 0, 700) };
    if (ok(c.tmax) && ok(c.tmin) && c.tmin > c.tmax) { invalid += 2; c.tmax = null; c.tmin = null; }
    map.set(c.key, c);
  }
  return { map, duplicates, invalid };
}

/** Zadnji dan z vsaj povprečno temperaturo. */
export function lastDataKey(map) {
  let last = null;
  for (const [k, d] of map) if (ok(d.tmean) && (!last || k > last)) last = k;
  return last;
}

/**
 * Statistika obdobja [from, to] (vključno).
 * Temperaturna povprečja: pravilo WMO po mesecih. Vsote in števci: samo brez manjkajočih dni.
 */
export function periodStats(map, from, to) {
  const t = { tmean: [], tmax: [], tmin: [] };
  let n = 0; let pHave = 0; let pSum = 0; let txHave = 0; let tnHave = 0;
  let hot = 0; let warm = 0; let tropical = 0; let frost = 0; let ice = 0; let wet = 0;
  let dry = 0; let dryMax = 0; let wetRun = 0; let wetMax = 0;
  let maxT = null; let minT = null; let maxP = null;
  const months = new Map(); // mesec → {miss, run, worstRun}
  for (let k = from; k <= to; k = addDays(k, 1)) {
    n += 1;
    const d = map.get(k);
    const mk = k.slice(0, 7);
    const m = months.get(mk) ?? { miss: 0, run: 0, worst: 0 };
    months.set(mk, m);
    if (d && ok(d.tmean)) { t.tmean.push(d.tmean); m.run = 0; } else { m.miss += 1; m.run += 1; m.worst = Math.max(m.worst, m.run); }
    if (d && ok(d.tmax)) {
      txHave += 1; t.tmax.push(d.tmax);
      if (d.tmax >= 30) hot += 1;
      if (d.tmax >= 25) warm += 1;
      if (d.tmax < 0) ice += 1;
      if (!maxT || d.tmax > maxT.value) maxT = { value: d.tmax, key: k };
    }
    if (d && ok(d.tmin)) {
      tnHave += 1; t.tmin.push(d.tmin);
      if (d.tmin >= 20) tropical += 1;
      if (d.tmin < 0) frost += 1;
      if (!minT || d.tmin < minT.value) minT = { value: d.tmin, key: k };
    }
    if (d && ok(d.p)) {
      pHave += 1; pSum += d.p;
      if (!maxP || d.p > maxP.value) maxP = { value: d.p, key: k };
      if (d.p >= KLIMA.wetDayMm) { wet += 1; wetRun += 1; dry = 0; } else { dry += 1; wetRun = 0; }
      dryMax = Math.max(dryMax, dry); wetMax = Math.max(wetMax, wetRun);
    } else { dry = 0; wetRun = 0; }
  }
  const tempOk = n > 0 && t.tmean.length > 0 && [...months.values()].every((m) => m.miss <= KLIMA.maxMissingPerMonth && m.worst <= KLIMA.maxConsecutiveMissing);
  const pOk = n > 0 && pHave === n;
  const txOk = n > 0 && txHave === n;
  const tnOk = n > 0 && tnHave === n;
  return {
    from, to, days: n, tempDays: t.tmean.length, precipDays: pHave,
    tmean: tempOk ? mean(t.tmean) : null,
    tmax: tempOk ? mean(t.tmax) : null,
    tmin: tempOk ? mean(t.tmin) : null,
    precip: pOk ? pSum : null,
    wetDays: pOk ? wet : null,
    drySpell: pOk ? dryMax : null,
    wetSpell: pOk ? wetMax : null,
    hot: txOk ? hot : null, warm: txOk ? warm : null, ice: txOk ? ice : null,
    tropical: tnOk ? tropical : null, frost: tnOk ? frost : null,
    maxT, minT, maxP,
  };
}

export const METRICS = ['tmean', 'tmax', 'tmin', 'precip', 'wetDays', 'drySpell', 'wetSpell', 'hot', 'warm', 'ice', 'tropical', 'frost'];

/* ——— okna ——— */
/** Meteorološke sezone; zima (dec–feb) nosi leto januarja. */
export const SEASONS = [
  { id: 'DJF', label: 'Zima', months: [12, 1, 2] },
  { id: 'MAM', label: 'Pomlad', months: [3, 4, 5] },
  { id: 'JJA', label: 'Poletje', months: [6, 7, 8] },
  { id: 'SON', label: 'Jesen', months: [9, 10, 11] },
];
export function seasonOf(key) {
  const y = Number(key.slice(0, 4)); const m = Number(key.slice(5, 7));
  const s = SEASONS.find((x) => x.months.includes(m));
  return { ...s, year: m === 12 ? y + 1 : y };
}
/** Celotno okno sezone `id` za leto `year`. */
export function seasonRange(id, year) {
  const s = SEASONS.find((x) => x.id === id);
  const first = s.months[0]; const last = s.months[2];
  const fy = id === 'DJF' ? year - 1 : year;
  return { from: `${fy}-${pad(first)}-01`, to: `${year}-${pad(last)}-${monthDays(year, last)}` };
}
export const monthRange = (year, m) => ({ from: `${year}-${pad(m)}-01`, to: `${year}-${pad(m)}-${monthDays(year, m)}` });
export const yearRange = (year) => ({ from: `${year}-01-01`, to: `${year}-12-31` });

/** Isto koledarsko okno, premaknjeno za `delta` let (29. 2. → 28. 2. v navadnem letu). */
export function shiftWindow(win, delta) {
  const f = (k) => md(Number(k.slice(0, 4)) + delta, k.slice(5));
  const from = f(win.from);
  let to = f(win.to);
  // konec februarja v prestopnem letu vključi 29. 2., če okno sega do konca februarja
  if (win.to.slice(5) === '02-28' && !isLeap(Number(win.to.slice(0, 4))) && isLeap(Number(to.slice(0, 4)))) to = `${to.slice(0, 4)}-02-29`;
  return { from, to };
}
/** Okna do danes: tekoči mesec, sezona in leto do zadnjega podatka. */
export function toDateWindows(lastKey) {
  const y = Number(lastKey.slice(0, 4));
  const s = seasonOf(lastKey);
  return {
    month: { from: `${lastKey.slice(0, 7)}-01`, to: lastKey, year: y },
    season: { from: seasonRange(s.id, s.year).from, to: lastKey, year: s.year, season: s },
    year: { from: `${y}-01-01`, to: lastKey, year: y },
  };
}

/**
 * Normala za okno: za vsako referenčno leto isto koledarsko okno.
 * `win.year` je leto, h kateremu okno spada (za zimo leto januarja).
 */
export function reference(map, win, [refFrom, refTo]) {
  const base = win.year ?? Number(win.to.slice(0, 4));
  const years = [];
  for (let y = refFrom; y <= refTo; y++) {
    const w = shiftWindow(win, y - base);
    years.push({ year: y, ...periodStats(map, w.from, w.to) });
  }
  const need = Math.ceil((refTo - refFrom + 1) * KLIMA.minRefShare);
  const norm = {}; const values = {};
  for (const m of METRICS) {
    const v = years.map((s) => s[m]).filter(ok);
    values[m] = v;
    norm[m] = v.length >= need ? mean(v) : null;
  }
  return { norm, values, years: years.length, need };
}

export const anomaly = (value, normal) => (ok(value) && ok(normal) ? value - normal : null);
/** Delež običajne količine v %; pri normali 0 ni opredeljen. */
export const percentOfNormal = (value, normal) => (ok(value) && ok(normal) && normal > 0 ? (value / normal) * 100 : null);
/** Percentil med referenčnimi leti: delež nižjih + polovica enakih. */
export function percentileRank(values, x) {
  const v = values.filter(ok);
  if (!v.length || !ok(x)) return null;
  const below = v.filter((a) => a < x).length;
  const equal = v.filter((a) => a === x).length;
  return ((below + equal / 2) / v.length) * 100;
}

/** Primerjava enega okna z normalo. */
export function compare(map, win, period) {
  const cur = periodStats(map, win.from, win.to);
  const ref = reference(map, win, period);
  const out = { win, cur, ref, anom: {}, pct: percentOfNormal(cur.precip, ref.norm.precip), rank: {} };
  for (const m of METRICS) {
    out.anom[m] = anomaly(cur[m], ref.norm[m]);
    out.rank[m] = ref.norm[m] == null ? null : percentileRank(ref.values[m], cur[m]);
  }
  return out;
}

/** Mesečne anomalije leta; tekoči mesec do zadnjega podatka, prihodnji izpuščeni. */
export function monthlyAnomalies(map, year, period, lastKey) {
  const out = [];
  for (let m = 1; m <= 12; m++) {
    const r = monthRange(year, m);
    if (r.from > lastKey) break;
    const partial = r.to > lastKey;
    out.push({ month: m, partial, ...compare(map, { from: r.from, to: partial ? lastKey : r.to, year }, period) });
  }
  return out;
}

/** Zadnjih `count` zaključenih sezon (najstarejša prva). */
export function seasonalAnomalies(map, period, lastKey, count = 12) {
  let { id, year } = seasonOf(lastKey);
  const order = SEASONS.map((s) => s.id);
  const out = [];
  if (seasonRange(id, year).to > lastKey) [id, year] = prevSeason(order, id, year);
  for (let i = 0; i < count; i++) {
    const r = seasonRange(id, year);
    out.unshift({ id, year, label: SEASONS.find((s) => s.id === id).label, ...compare(map, { ...r, year }, period) });
    [id, year] = prevSeason(order, id, year);
  }
  return out;
}
function prevSeason(order, id, year) {
  const i = order.indexOf(id);
  return i === 0 ? [order[3], year - 1] : [order[i - 1], year];
}

/**
 * Letna povprečja in anomalije.
 * `upto` (MM-DD) → vsako leto samo od 1. 1. do tega dne (primerljivo s tekočim letom); sicer samo celotna leta.
 */
export function annualSeries(map, period, firstYear, lastKey, upto = null) {
  const lastYear = Number(lastKey.slice(0, 4));
  const rows = [];
  for (let y = firstYear; y <= lastYear; y++) {
    const to = upto ? md(y, upto) : `${y}-12-31`;
    if (to > lastKey) continue;
    const s = periodStats(map, `${y}-01-01`, to);
    rows.push({ year: y, tmean: s.tmean, precip: s.precip });
  }
  const need = Math.ceil((period[1] - period[0] + 1) * KLIMA.minRefShare);
  const inRef = (f) => rows.filter((r) => r.year >= period[0] && r.year <= period[1]).map((r) => r[f]).filter(ok);
  const nt = inRef('tmean'); const np = inRef('precip');
  const tn = nt.length >= need ? mean(nt) : null;
  const pn = np.length >= need ? mean(np) : null;
  return rows.map((r) => ({ ...r, tAnom: anomaly(r.tmean, tn), pPct: percentOfNormal(r.precip, pn) }));
}
/** Razvrstitev (1 = najtoplejše/največ); izenačene vrednosti imajo isto mesto. */
export function ranked(rows, field) {
  const v = rows.filter((r) => ok(r[field])).sort((a, b) => b[field] - a[field]);
  return v.map((r) => ({ ...r, place: 1 + v.filter((o) => o[field] > r[field]).length }));
}

/** Dnevna normala povprečne temperature za koledarski dan (± okno čez referenčna leta). */
export function dayNormal(map, key, [refFrom, refTo]) {
  const mmdd = key.slice(5);
  const h = KLIMA.dayNormalHalfWindow;
  const v = [];
  let years = 0;
  for (let y = refFrom; y <= refTo; y++) {
    const centre = md(y, mmdd);
    let any = false;
    for (let o = -h; o <= h; o++) {
      const d = map.get(addDays(centre, o));
      if (d && ok(d.tmean)) { v.push(d.tmean); any = true; }
    }
    if (any) years += 1;
  }
  return years >= Math.ceil((refTo - refFrom + 1) * KLIMA.minRefShare) ? mean(v) : null;
}

/** Dnevne anomalije od `from` do `to` in njihova vsota (°C·dan). */
export function dailyAnomalies(map, from, to, period) {
  const cache = new Map();
  const out = [];
  let sum = 0;
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const mmdd = k.slice(5);
    if (!cache.has(mmdd)) cache.set(mmdd, dayNormal(map, k, period));
    const d = map.get(k);
    const a = anomaly(d?.tmean ?? null, cache.get(mmdd));
    if (a != null) sum += a;
    out.push({ key: k, value: a, cumulative: sum });
  }
  return out;
}

/**
 * Kumulativne padavine leta in povprečni kumulativni potek v referenčnem obdobju.
 * Po prvem manjkajočem dnevu leta se kumulativa ne prikazuje več.
 */
export function cumulativePrecip(map, year, lastKey, [refFrom, refTo]) {
  const refCum = [];
  for (let y = refFrom; y <= refTo; y++) {
    let acc = 0; let broken = false;
    const row = new Map();
    for (let k = `${y}-01-01`; k <= `${y}-12-31`; k = addDays(k, 1)) {
      const d = map.get(k);
      if (!d || !ok(d.p)) broken = true;
      if (broken) break;
      acc += d.p;
      row.set(k.slice(5), acc);
    }
    refCum.push(row);
  }
  const need = Math.ceil((refTo - refFrom + 1) * KLIMA.minRefShare);
  const out = [];
  let acc = 0; let broken = false;
  for (let k = `${year}-01-01`; k <= `${year}-12-31`; k = addDays(k, 1)) {
    let current = null;
    if (k <= lastKey) {
      const d = map.get(k);
      if (!d || !ok(d.p)) broken = true;
      if (!broken) { acc += d.p; current = acc; }
    }
    const mmdd = k.slice(5);
    const v = refCum.map((r) => r.get(mmdd) ?? (mmdd === '02-29' ? r.get('02-28') : undefined)).filter(ok);
    out.push({ key: k, current, normal: v.length >= need ? mean(v) : null });
  }
  return out;
}
