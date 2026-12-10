/**
 * Klimatološki indeksi ETCCDI in lokalni kazalniki – čiste funkcije nad dnevnimi podatki.
 * Definicije: https://etccdi.pacificclimate.org/list_27_indices.shtml
 * Letne vrednosti se računajo SAMO za leta s popolnimi dnevnimi podatki.
 * Percentilni indeksi: prag za koledarski dan iz 5-dnevnega okna v bazi 1961–1990; prikazani so le za leta
 * zunaj baze, ker bi leta znotraj baze zahtevala postopek bootstrap (Zhang idr. 2005), ki ni implementiran.
 */
import { addDays } from './agro-water.js';

export const BASE = [1961, 1990];
const ok = (v) => v != null && Number.isFinite(v);

/** Kvantil po Hyndman–Fan, tip 8 (mediansko nepristranski). */
export function quantile(sorted, p) {
  const n = sorted.length;
  if (!n) return null;
  const h = (n + 1 / 3) * p + 1 / 3;
  if (h <= 1) return sorted[0];
  if (h >= n) return sorted[n - 1];
  const lo = Math.floor(h);
  return sorted[lo - 1] + (h - lo) * (sorted[lo] - sorted[lo - 1]);
}

/** Koledarski dnevi navadnega leta (MM-DD). 29. 2. uporablja prag 28. 2. */
function calendar() {
  const out = [];
  for (let k = '2001-01-01'; k <= '2001-12-31'; k = addDays(k, 1)) out.push(k.slice(5));
  return out;
}

/**
 * Pragovi po koledarskih dnevih: { tx90, tx10, tn90, tn10 } → Map MM-DD → °C.
 * null, če v bazi manjka več kot 20 % vrednosti.
 */
export function percentileThresholds(map, [from, to] = BASE) {
  const out = { tx90: new Map(), tx10: new Map(), tn90: new Map(), tn10: new Map() };
  const need = (to - from + 1) * 5 * 0.8;
  for (const mmdd of calendar()) {
    const tx = []; const tn = [];
    for (let y = from; y <= to; y++) {
      const centre = `${y}-${mmdd}`;
      for (let o = -2; o <= 2; o++) {
        const d = map.get(addDays(centre, o));
        if (d && ok(d.tmax)) tx.push(d.tmax);
        if (d && ok(d.tmin)) tn.push(d.tmin);
      }
    }
    if (tx.length < need || tn.length < need) return null;
    tx.sort((a, b) => a - b); tn.sort((a, b) => a - b);
    out.tx90.set(mmdd, quantile(tx, 0.9)); out.tx10.set(mmdd, quantile(tx, 0.1));
    out.tn90.set(mmdd, quantile(tn, 0.9)); out.tn10.set(mmdd, quantile(tn, 0.1));
  }
  return out;
}

/** Vsi dnevi leta; null, če katerikoli dan ali vrednost manjka. */
export function fullYear(map, year) {
  const out = [];
  for (let k = `${year}-01-01`; k <= `${year}-12-31`; k = addDays(k, 1)) {
    const d = map.get(k);
    if (!d || !ok(d.tmean) || !ok(d.tmax) || !ok(d.tmin) || !ok(d.p)) return null;
    out.push(d);
  }
  return out;
}

export function longestRun(days, pred) {
  let run = 0; let best = 0;
  for (const d of days) { run = pred(d) ? run + 1 : 0; if (run > best) best = run; }
  return best;
}
/** Število dni v nizih dolžine vsaj `min`. */
export function daysInSpells(days, pred, min) {
  let run = 0; let total = 0;
  for (const d of days) {
    if (pred(d)) { run += 1; if (run === min) total += min; else if (run > min) total += 1; } else run = 0;
  }
  return total;
}

/** Rastna sezona (severna polobla): od prvega niza ≥ 6 dni s TG > 5 °C do prvega niza ≥ 6 dni s TG < 5 °C po 1. 7. */
export function growingSeason(days) {
  let start = -1; let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = days[i].tmean > 5 ? run + 1 : 0;
    if (run === 6) { start = i - 5; break; }
  }
  if (start < 0) return 0;
  const july = days.findIndex((d) => d.key.slice(5) >= '07-01');
  let end = days.length;
  run = 0;
  for (let i = Math.max(july, start + 6); i < days.length; i++) {
    run = days[i].tmean < 5 ? run + 1 : 0;
    if (run === 6) { end = i - 5; break; }
  }
  return end - start;
}

const thr = (m, key) => m.get(key.slice(5) === '02-29' ? '02-28' : key.slice(5));

/** Letne vrednosti vseh indeksov; null za nepopolno leto. */
export function yearIndices(map, year, thresholds = null) {
  const d = fullYear(map, year);
  if (!d) return null;
  const count = (f) => d.filter(f).length;
  const wet = d.filter((x) => x.p >= 1);
  const prcptot = wet.reduce((s, x) => s + x.p, 0);
  let rx5 = 0;
  for (let i = 4; i < d.length; i++) rx5 = Math.max(rx5, d[i].p + d[i - 1].p + d[i - 2].p + d[i - 3].p + d[i - 4].p);
  const out = {
    year,
    FD: count((x) => x.tmin < 0), ID: count((x) => x.tmax < 0),
    SU: count((x) => x.tmax > 25), TR: count((x) => x.tmin > 20),
    TXx: Math.max(...d.map((x) => x.tmax)), TNn: Math.min(...d.map((x) => x.tmin)),
    CDD: longestRun(d, (x) => x.p < 1), CWD: longestRun(d, (x) => x.p >= 1),
    Rx1day: Math.max(...d.map((x) => x.p)), Rx5day: rx5,
    R10mm: count((x) => x.p >= 10), R20mm: count((x) => x.p >= 20),
    SDII: wet.length ? prcptot / wet.length : null, PRCPTOT: prcptot,
    GSL: growingSeason(d),
    HOT30: count((x) => x.tmax >= 30), HOT35: count((x) => x.tmax >= 35), TROP: count((x) => x.tmin >= 20),
    TX90p: null, TN90p: null, TX10p: null, TN10p: null, WSDI: null, CSDI: null,
  };
  if (thresholds && year > BASE[1]) {
    const share = (f) => (count(f) / d.length) * 100;
    out.TX90p = share((x) => x.tmax > thr(thresholds.tx90, x.key));
    out.TN90p = share((x) => x.tmin > thr(thresholds.tn90, x.key));
    out.TX10p = share((x) => x.tmax < thr(thresholds.tx10, x.key));
    out.TN10p = share((x) => x.tmin < thr(thresholds.tn10, x.key));
    out.WSDI = daysInSpells(d, (x) => x.tmax > thr(thresholds.tx90, x.key), 6);
    out.CSDI = daysInSpells(d, (x) => x.tmin < thr(thresholds.tn10, x.key), 6);
  }
  return out;
}

export function indexSeries(map, fromYear, toYear, thresholds = null) {
  const out = [];
  for (let y = fromYear; y <= toYear; y++) {
    const r = yearIndices(map, y, thresholds);
    if (r) out.push(r);
  }
  return out;
}

/** Povprečje indeksa v obdobju; null pri < 80 % let. */
export function periodMean(series, id, [from, to]) {
  const v = series.filter((r) => r.year >= from && r.year <= to).map((r) => r[id]).filter(ok);
  return v.length >= Math.ceil((to - from + 1) * 0.8) ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export const INDICES = [
  { id: 'SU', name: 'SU25 – poletni dnevi', unit: 'dni', dec: 0, group: 'Temperatura', text: 'Dnevi z najvišjo temperaturo nad 25 °C (strogo večjo).' },
  { id: 'TR', name: 'TR20 – tropske noči (ETCCDI)', unit: 'dni', dec: 0, group: 'Temperatura', text: 'Dnevi z najnižjo temperaturo nad 20 °C (strogo večjo). ARSO šteje tudi točno 20 °C.' },
  { id: 'FD', name: 'FD0 – hladni dnevi', unit: 'dni', dec: 0, group: 'Temperatura', text: 'Dnevi z najnižjo temperaturo pod 0 °C.' },
  { id: 'ID', name: 'ID0 – ledeni dnevi', unit: 'dni', dec: 0, group: 'Temperatura', text: 'Dnevi, ko tudi najvišja temperatura ostane pod 0 °C.' },
  { id: 'TXx', name: 'TXx – najvišja dnevna temperatura', unit: '°C', dec: 1, group: 'Temperatura', text: 'Največja dnevna najvišja temperatura v letu.' },
  { id: 'TNn', name: 'TNn – najnižja dnevna temperatura', unit: '°C', dec: 1, group: 'Temperatura', text: 'Najmanjša dnevna najnižja temperatura v letu.' },
  { id: 'TX90p', name: 'TX90p – topli dnevi', unit: '%', dec: 1, group: 'Percentili', text: 'Delež dni z najvišjo temperaturo nad 90. percentilom za ta koledarski dan (baza 1961–1990).' },
  { id: 'TN90p', name: 'TN90p – tople noči', unit: '%', dec: 1, group: 'Percentili', text: 'Delež dni z najnižjo temperaturo nad 90. percentilom (baza 1961–1990).' },
  { id: 'TX10p', name: 'TX10p – hladni dnevi', unit: '%', dec: 1, group: 'Percentili', text: 'Delež dni z najvišjo temperaturo pod 10. percentilom (baza 1961–1990).' },
  { id: 'TN10p', name: 'TN10p – hladne noči', unit: '%', dec: 1, group: 'Percentili', text: 'Delež dni z najnižjo temperaturo pod 10. percentilom (baza 1961–1990).' },
  { id: 'WSDI', name: 'WSDI – trajanje toplih obdobij', unit: 'dni', dec: 0, group: 'Percentili', text: 'Dnevi v nizih vsaj 6 zaporednih dni z najvišjo temperaturo nad 90. percentilom. Ni isto kot vročinski val po ARSO. Nizi se štejejo znotraj koledarskega leta.' },
  { id: 'CSDI', name: 'CSDI – trajanje hladnih obdobij', unit: 'dni', dec: 0, group: 'Percentili', text: 'Dnevi v nizih vsaj 6 zaporednih dni z najnižjo temperaturo pod 10. percentilom.' },
  { id: 'PRCPTOT', name: 'PRCPTOT – padavine mokrih dni', unit: 'mm', dec: 0, group: 'Padavine', text: 'Vsota padavin v dneh z vsaj 1 mm.' },
  { id: 'SDII', name: 'SDII – intenzivnost padavin', unit: 'mm/dan', dec: 1, group: 'Padavine', text: 'Povprečne padavine na mokri dan (vsaj 1 mm).' },
  { id: 'Rx1day', name: 'Rx1day – največ v enem dnevu', unit: 'mm', dec: 1, group: 'Padavine', text: 'Največja dnevna količina padavin v letu (koledarski dan, ne drsečih 24 ur).' },
  { id: 'Rx5day', name: 'Rx5day – največ v petih dneh', unit: 'mm', dec: 1, group: 'Padavine', text: 'Največja vsota petih zaporednih dni.' },
  { id: 'R10mm', name: 'R10mm – dnevi z vsaj 10 mm', unit: 'dni', dec: 0, group: 'Padavine', text: 'Število dni z vsaj 10 mm padavin.' },
  { id: 'R20mm', name: 'R20mm – dnevi z vsaj 20 mm', unit: 'dni', dec: 0, group: 'Padavine', text: 'Število dni z vsaj 20 mm padavin.' },
  { id: 'CDD', name: 'CDD – najdaljše suho obdobje', unit: 'dni', dec: 0, group: 'Padavine', text: 'Najdaljši niz dni z manj kot 1 mm (znotraj koledarskega leta).' },
  { id: 'CWD', name: 'CWD – najdaljše mokro obdobje', unit: 'dni', dec: 0, group: 'Padavine', text: 'Najdaljši niz dni z vsaj 1 mm (znotraj koledarskega leta).' },
  { id: 'GSL', name: 'GSL – dolžina rastne sezone', unit: 'dni', dec: 0, group: 'Rast', text: 'Od prvega niza 6 dni s povprečno temperaturo nad 5 °C do prvega takega niza pod 5 °C po 1. juliju.' },
  { id: 'HOT30', name: 'Vroči dnevi (≥ 30 °C)', unit: 'dni', dec: 0, group: 'Lokalni kazalniki', text: 'Lokalni kazalnik po ARSO: najvišja temperatura vsaj 30 °C.' },
  { id: 'HOT35', name: 'Zelo vroči dnevi (≥ 35 °C)', unit: 'dni', dec: 0, group: 'Lokalni kazalniki', text: 'Lokalni kazalnik: najvišja temperatura vsaj 35 °C.' },
  { id: 'TROP', name: 'Tropske noči po ARSO (≥ 20 °C)', unit: 'dni', dec: 0, group: 'Lokalni kazalniki', text: 'Najnižja temperatura ne pade pod 20 °C.' },
];
