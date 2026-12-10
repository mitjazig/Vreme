/**
 * Vremenski rekordi – čiste funkcije.
 * Dan: { key, tmean, tmax, tmin, p, gust?, pmax?, pmin? }. Manjkajoče = null.
 * Rekord vrne vse datume z isto vrednostjo (izenačitve).
 */
import { addDays } from './agro-water.js';

const ok = (v) => v != null && Number.isFinite(v);
const monthLen = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };

/** Ekstrem po polju; dir = 'max' | 'min'. @returns {{value, keys:string[]}|null} */
export function extreme(rows, field, dir = 'max', round = 2) {
  let best = null; let keys = [];
  const f = 10 ** round;
  for (const r of rows) {
    if (!ok(r[field])) continue;
    const v = Math.round(r[field] * f) / f;
    if (best == null || (dir === 'max' ? v > best : v < best)) { best = v; keys = [r.key]; }
    else if (v === best) keys.push(r.key);
  }
  return best == null ? null : { value: best, keys };
}

/**
 * Mesečni in letni agregati. Povprečje temperature zahteva vsaj `share` dni; vsota padavin prav tako,
 * pri letu pa mora biti zraven vsak mesec popoln – nepopolna leta ne tekmujejo.
 */
export function aggregates(days, share = 0.95) {
  const months = new Map(); const years = new Map();
  for (const d of days) {
    const m = d.key.slice(0, 7);
    const o = months.get(m) ?? { key: m, t: [], p: [], };
    if (ok(d.tmean)) o.t.push(d.tmean);
    if (ok(d.p)) o.p.push(d.p);
    months.set(m, o);
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const mRows = [...months.values()].map((o) => {
    const need = Math.ceil(monthLen(o.key) * share);
    return { key: o.key, tmean: o.t.length >= need ? sum(o.t) / o.t.length : null, p: o.p.length >= need ? sum(o.p) : null, tn: o.t, pn: o.p };
  });
  for (const m of mRows) {
    const y = m.key.slice(0, 4);
    const o = years.get(y) ?? { key: y, months: 0, tOk: 0, pOk: 0, t: [], p: 0 };
    o.months += 1;
    if (m.tmean != null) { o.tOk += 1; o.t.push(...m.tn); }
    if (m.p != null) { o.pOk += 1; o.p += sum(m.pn); }
    years.set(y, o);
  }
  const yRows = [...years.values()].map((o) => ({ key: o.key, tmean: o.tOk === 12 ? sum(o.t) / o.t.length : null, p: o.pOk === 12 ? o.p : null }));
  return { months: mRows.map(({ tn, pn, ...r }) => r), years: yRows };
}

/** Najdaljši niz zaporednih koledarskih dni; manjkajoč dan niz prekine. */
export function longestSpell(days, pred) {
  let best = 0; let list = []; let run = 0; let start = null; let prev = null;
  for (const d of days) {
    const hit = ok(d.p) && pred(d.p);
    if (hit && prev && addDays(prev, 1) === d.key && run) run += 1;
    else if (hit) { run = 1; start = d.key; } else run = 0;
    prev = d.key;
    if (run && run > best) { best = run; list = [{ from: start, to: d.key }]; }
    else if (run && run === best) list.push({ from: start, to: d.key });
  }
  return best ? { value: best, spells: list } : null;
}

/**
 * Največ padavin v poljubnih zaporednih 24 urah iz števca, ki se ob polnoči ponastavi.
 * Prirastek šteje le med meritvama, oddaljenima največ 3 ure (daljša luknja: neznano, kdaj je padlo).
 */
export function rolling24h(readings) {
  const rs = readings.filter((r) => r.time instanceof Date && ok(r.precipTotal)).sort((a, b) => a.time - b.time);
  const inc = [];
  for (let i = 1; i < rs.length; i++) {
    if (rs[i].time - rs[i - 1].time > 3 * 3600_000) continue;
    const d = rs[i].precipTotal - rs[i - 1].precipTotal;
    const mm = d >= 0 ? d : rs[i].precipTotal;
    if (mm > 0 && mm < 150) inc.push({ t: rs[i].time.getTime(), mm });
  }
  let best = null; let j = 0; let acc = 0;
  for (let i = 0; i < inc.length; i++) {
    acc += inc[i].mm;
    while (inc[i].t - inc[j].t >= 24 * 3600_000) { acc -= inc[j].mm; j += 1; }
    if (!best || acc > best.value + 1e-9) best = { value: acc, from: inc[j].t - 3600_000, to: inc[i].t };
  }
  return best;
}

/**
 * Dnevni povzetki iz urnih meritev postaje. Temperature, tlak in povprečja zahtevajo vsaj `minN` meritev;
 * neverjetne vrednosti se zavržejo. `dayKey(date)` vrne lokalni datum.
 */
export function stationDays(readings, dayKey, minN = 18) {
  const by = new Map();
  const good = (v, lo, hi) => ok(v) && v >= lo && v <= hi;
  for (const r of readings) {
    if (!(r.time instanceof Date)) continue;
    const k = dayKey(r.time);
    const o = by.get(k) ?? { t: [], p: [], g: [], pr: [] };
    if (good(r.temp, -35, 45)) o.t.push(r.temp);
    if (good(r.precipTotal, 0, 500)) o.p.push(r.precipTotal);
    if (good(r.windGust, 0, 70)) o.g.push(r.windGust);
    if (good(r.pressure, 940, 1060)) o.pr.push(r.pressure);
    by.set(k, o);
  }
  return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, o]) => {
    const full = o.t.length >= minN;
    return {
      key,
      tmean: full ? o.t.reduce((a, b) => a + b, 0) / o.t.length : null,
      // absolutni skrajni vrednosti veljata tudi v nepopolnem dnevu, dnevni najvišja/najnižja pa ne
      tmax: full ? Math.max(...o.t) : null,
      tmin: full ? Math.min(...o.t) : null,
      absMax: o.t.length ? Math.max(...o.t) : null,
      absMin: o.t.length ? Math.min(...o.t) : null,
      p: o.p.length >= minN ? Math.max(...o.p) : null,
      gust: o.g.length ? Math.max(...o.g) : null,
      pmax: o.pr.length ? Math.max(...o.pr) : null,
      pmin: o.pr.length ? Math.min(...o.pr) : null,
    };
  });
}

/** Uradni rekordi postaje ARSO Koper (ročni prepis iz preglednice, obdobje 1950–2020). */
export const ARSO_KOPER_RECORDS = [
  ['Najvišja temperatura', '38,8 °C', '5. 8. 2017'],
  ['Najnižja temperatura', '−12,7 °C', '10. 2. 1956'],
  ['Največ dnevnih padavin', '154 mm', '30. 7. 2010'],
  ['Največ mesečnih padavin', '330 mm', 'september 1965'],
  ['Najmanj mesečnih padavin', '0 mm', 'oktober 1965, januar 1989, december 2016 (izenačeno)'],
  ['Največ letnih padavin', '1469 mm', '2010'],
  ['Najmanj letnih padavin', '683 mm', '2015'],
  ['Največ vročih dni v letu (≥ 30 °C)', '75', '2003'],
  ['Največ tropskih noči v letu (≥ 20 °C)', '77', '2003'],
  ['Največ hladnih dni v letu (< 0 °C)', '49', '1963'],
];
