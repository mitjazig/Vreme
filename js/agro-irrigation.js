/**
 * Potencialna vodna potreba kulture (ETc = Kc · ET₀) – čiste funkcije.
 * ETc je POTENCIALNA evapotranspiracija kulture v standardnih razmerah. Razlika D = ETc − P je klimatska primerjava,
 * ne bilanca parcele (brez zaloge vode v tleh, korenin, odtoka, učinkovitosti namakanja) in NI količina za namakanje.
 * Padavine so surove (brez zmanjšanja za odtok/prestrezanje). Faze ne določamo po datumu.
 */
import { AGRO } from './agro-config.js';
import { CROPS, STAGES } from './agro-crops.js';
import { addDays } from './agro-water.js';

const ok = (v) => v != null && Number.isFinite(v);

export const cropById = (id) => CROPS.find((c) => c.id === id) ?? null;

/** Kc za fazo ali razpon (najnižji–najvišji Kc kulture), če faza ni izbrana. */
export function kcFor(crop, stage) {
  if (!crop) return null;
  if (stage && crop.kc[stage] != null) return { lo: crop.kc[stage], hi: crop.kc[stage], known: true };
  const v = Object.values(crop.kc);
  return { lo: Math.min(...v), hi: Math.max(...v), known: false };
}

function pairDays(days, fromKey, toKey) {
  return days.filter((d) => d.key >= fromKey && d.key <= toKey && ok(d.p) && ok(d.et0));
}

/** ETc in D v enem oknu; zahtevana pokritost dni z obema podatkoma. */
function windowNeed(days, fromKey, toKey, n, kc, minHave) {
  const w = pairDays(days, fromKey, toKey);
  const et0 = w.reduce((a, d) => a + d.et0, 0);
  const p = w.reduce((a, d) => a + d.p, 0);
  const enough = w.length >= minHave;
  const srcs = [...new Set(w.map((d) => d.pSrc).filter(Boolean))];
  return {
    n, have: w.length, enough, p, et0, pSources: srcs,
    etc: { lo: et0 * kc.lo, hi: et0 * kc.hi },
    d: { lo: et0 * kc.lo - p, hi: et0 * kc.hi - p },
  };
}

/**
 * @param {Array} days  dnevna vrsta iz mergeDaily
 * @param {string} todayKey
 * @param {string} cropId
 * @param {string|null} stage 'ini' | 'mid' | 'end' | null
 */
export function cropNeed(days, todayKey, cropId, stage) {
  const crop = cropById(cropId);
  if (!crop) return { status: 'nosource' };
  const kc = kcFor(crop, stage);
  const yesterday = addDays(todayKey, -1);
  const win = (n) => windowNeed(days, addDays(yesterday, -(n - 1)), yesterday, n, kc, Math.ceil(n * AGRO.minCoverage));
  const past7 = win(7);
  const past14 = win(14);
  const next7 = windowNeed(days, addDays(todayKey, 1), addDays(todayKey, 7), 7, kc, 5);
  const status = past7.enough ? 'ok' : 'nodata';
  return { status, crop, kc, stage: stage || null, past7, past14, next7 };
}
