/**
 * Vročinski in hladni valovi, sušna obdobja in pregled »na ta dan« – čiste funkcije.
 * Dan: { key, tmean, tmax, tmin, p }. Manjkajoč dan ali vrednost niz vedno prekine.
 */
import { addDays } from './agro-water.js';

const ok = (v) => v != null && Number.isFinite(v);

/** Vročinski val po ARSO: vsaj 3 dni s povprečno dnevno temperaturo nad pragom podnebnega območja. */
export const HEAT = {
  minDays: 3,
  threshold: { koper: 25, rakitovec: 22 }, // Rakitovec: prag za hribovita območja je naša razvrstitev
};
/** Hladni val: definicija portala (ARSO je ne navaja). */
export const COLD_MIN_DAYS = 3;
/** Sušno obdobje: definicija portala. */
export const DRY_MIN_DAYS = 20;
export const DRY_MM = 1;

/** Nizi zaporednih koledarskih dni, ki izpolnjujejo pogoj, dolgi vsaj `min`. */
export function spells(map, pred, min, fromKey, toKey) {
  const out = [];
  let run = [];
  const close = () => {
    if (run.length >= min) out.push({ from: run[0].key, to: run.at(-1).key, days: run.length, list: run, ongoing: run.at(-1).key === toKey });
    run = [];
  };
  for (let k = fromKey; k <= toKey; k = addDays(k, 1)) {
    const d = map.get(k);
    if (d && pred(d)) run.push(d); else close();
  }
  close();
  return out;
}

const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;

export function heatWaves(map, threshold, fromKey, toKey) {
  return spells(map, (d) => ok(d.tmean) && d.tmean > threshold, HEAT.minDays, fromKey, toKey)
    .map(({ list, ...s }) => ({ ...s, mean: avg(list.map((d) => d.tmean)), peak: Math.max(...list.map((d) => d.tmax).filter(ok)) }));
}

/** @param {Map<string, number>} tn10 prag (10. percentil Tmin) po MM-DD; 29. 2. uporablja 28. 2. */
export function coldWaves(map, tn10, fromKey, toKey) {
  const limit = (k) => tn10.get(k.slice(5) === '02-29' ? '02-28' : k.slice(5));
  return spells(map, (d) => ok(d.tmin) && d.tmin < limit(d.key), COLD_MIN_DAYS, fromKey, toKey)
    .map(({ list, ...s }) => ({ ...s, mean: avg(list.map((d) => d.tmin)), peak: Math.min(...list.map((d) => d.tmin)) }));
}

export function drySpells(map, fromKey, toKey) {
  return spells(map, (d) => ok(d.p) && d.p < DRY_MM, DRY_MIN_DAYS, fromKey, toKey)
    .map(({ list, ...s }) => ({ ...s, total: list.reduce((a, d) => a + d.p, 0) }));
}

/** Število dogodkov in dni po letih začetka; leta brez dogodka imajo 0. */
export function perYear(events, fromYear, toYear) {
  const out = [];
  for (let y = fromYear; y <= toYear; y++) {
    const e = events.filter((x) => Number(x.from.slice(0, 4)) === y);
    out.push({ year: y, count: e.length, days: e.reduce((a, x) => a + x.days, 0) });
  }
  return out;
}

/** Vrednosti istega koledarskega dne po letih (29. 2. samo prestopna leta). Dnevi po `lastKey` so izpuščeni. */
export function sameDay(map, mmdd, lastKey) {
  return [...map.values()]
    .filter((d) => d.key.slice(5) === mmdd && d.key <= lastKey)
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Skrajnost polja med vrsticami, z izenačenji. */
export function best(rows, field, dir = 'max') {
  const v = rows.filter((r) => ok(r[field]));
  if (!v.length) return null;
  const value = (dir === 'max' ? Math.max : Math.min)(...v.map((r) => r[field]));
  return { value, years: v.filter((r) => r[field] === value).map((r) => r.key.slice(0, 4)) };
}
