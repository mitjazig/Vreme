/**
 * Temperaturne vsote in štetje dni – čiste funkcije.
 * GDD (metoda »povprečje«): max(0, (Tmax + Tmin) / 2 − Tbaza), brez zgornje omejitve.
 * Baza se izbere (0, 5, 10 °C); metoda in baza sta vedno izpisana. Metod ne mešamo.
 */
import { AGRO } from './agro-config.js';

const ok = (v) => v != null && Number.isFinite(v);

export const GDD_METHOD = 'povprečje dnevne najvišje in najnižje temperature';

export function gddDay(tmax, tmin, base) {
  if (!ok(tmax) || !ok(tmin)) return null;
  return Math.max(0, (tmax + tmin) / 2 - base);
}

/** Kumulativni GDD od `fromKey` do `toKey` (vključno); dnevi brez temperature so izpuščeni in prešteti. */
export function gddSeries(days, base, fromKey, toKey) {
  let acc = 0; let missing = 0;
  const series = [];
  for (const d of days) {
    if (d.key < fromKey || d.key > toKey || d.future) continue;
    const g = gddDay(d.tmax, d.tmin, base);
    if (g == null) missing += 1; else acc += g;
    series.push({ key: d.key, daily: g, cumulative: acc });
  }
  return { total: acc, missing, days: series.length, series };
}

/** Štetje dni in ekstremi za obdobje. */
export function seasonStats(days, fromKey, toKey) {
  const w = days.filter((d) => d.key >= fromKey && d.key <= toKey && !d.future);
  const frost = w.filter((d) => ok(d.tmin) && d.tmin < AGRO.frostDayTmin);
  const hot = w.filter((d) => ok(d.tmax) && d.tmax >= AGRO.hotDayTmax);
  const mins = w.filter((d) => ok(d.tmin));
  const maxs = w.filter((d) => ok(d.tmax));
  const pickMin = mins.length ? mins.reduce((a, b) => (b.tmin < a.tmin ? b : a)) : null;
  const pickMax = maxs.length ? maxs.reduce((a, b) => (b.tmax > a.tmax ? b : a)) : null;
  return {
    days: w.length, frostDays: frost.length, hotDays: hot.length,
    lastFrost: frost.length ? frost[frost.length - 1].key : null,
    minT: pickMin ? { value: pickMin.tmin, key: pickMin.key } : null,
    maxT: pickMax ? { value: pickMax.tmax, key: pickMax.key } : null,
  };
}
