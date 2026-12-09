/**
 * Verifikacija vremenskih modelov – čiste funkcije brez DOM-a in omrežja.
 *
 * Napaka = napoved − meritev postaje. Vsi časi so UTC (ms); prikaz v Europe/Ljubljana
 * je naloga UI. Modeli se primerjajo na SKUPNEM naboru veljavnih ur.
 * Spremenljivke so parametrizirane (VARIABLES), da se lahko pozneje doda veter, vlaga,
 * tlak in padavine brez spremembe statistike.
 */

const HOUR = 3600_000;

export const VARIABLES = {
  temp: {
    label: 'Temperatura',
    unit: '°C',
    /** meritev postaje (normalizeReading iz sheets.js) */
    obs: (r) => r.temp,
    /** predpona urne spremenljivke v Open-Meteo */
    apiVar: 'temperature_2m',
    tolerances: [1, 2],
  },
};

/** Meje za razglasitev »najboljšega modela«. */
export const MIN_COMPARISONS = 24;
export const MIN_COVERAGE = 0.7;

const finite = (v) => v != null && Number.isFinite(v);

/**
 * Meritve postaje → povprečje po urah UTC (ključ = ura v ms).
 * Meritev spada v najbližjo polno uro (±30 min); več meritev v isti uri se povpreči.
 * @param {Array<{time: Date}>} readings
 * @param {(r: object) => number|null} getter
 * @returns {Map<number, number>}
 */
export function bucketObservations(readings, getter) {
  const sums = new Map();
  for (const r of readings ?? []) {
    const v = getter(r);
    const t = r.time instanceof Date ? r.time.getTime() : NaN;
    if (!finite(v) || !Number.isFinite(t)) continue;
    const hour = Math.round(t / HOUR) * HOUR;
    const s = sums.get(hour) ?? { sum: 0, n: 0 };
    s.sum += v;
    s.n += 1;
    sums.set(hour, s);
  }
  const out = new Map();
  for (const [h, s] of sums) out.set(h, s.sum / s.n);
  return out;
}

/**
 * Pari (ura, meritev, napoved) za en model; samo ure, kjer obstajata oba podatka.
 * @param {Map<number, number>} obs
 * @param {{times: number[], values: Array<number|null>}} series
 */
export function pairSeries(obs, series) {
  const pairs = [];
  if (!series?.times) return pairs;
  for (let i = 0; i < series.times.length; i++) {
    const t = series.times[i];
    const fc = series.values[i];
    const o = obs.get(t);
    if (finite(fc) && finite(o)) pairs.push({ t, obs: o, fc });
  }
  return pairs;
}

/**
 * Pari vseh modelov, omejeni na presek ur, kjer imajo VSI modeli z vsaj enim parom
 * podatke. Model brez nobenega para se izloči (ne zmanjša skupnega nabora).
 * @param {Record<string, Array<{t:number,obs:number,fc:number}>>} pairsByModel
 * @returns {{ common: Record<string, Array>, excluded: string[], hours: number }}
 */
export function commonPairs(pairsByModel) {
  const ids = Object.keys(pairsByModel);
  const usable = ids.filter((id) => pairsByModel[id].length > 0);
  const excluded = ids.filter((id) => !usable.includes(id));
  if (!usable.length) return { common: {}, excluded, hours: 0 };

  let shared = new Set(pairsByModel[usable[0]].map((p) => p.t));
  for (const id of usable.slice(1)) {
    const ts = new Set(pairsByModel[id].map((p) => p.t));
    shared = new Set([...shared].filter((t) => ts.has(t)));
  }
  const common = {};
  for (const id of usable) common[id] = pairsByModel[id].filter((p) => shared.has(p.t));
  return { common, excluded, hours: shared.size };
}

/**
 * @param {Array<{obs:number, fc:number}>} pairs
 * @param {number} possibleHours – št. ur v izbranem obdobju (za pokritost)
 * @param {number[]} tolerances – npr. [1, 2]
 */
export function computeStats(pairs, possibleHours, tolerances = [1, 2]) {
  const n = pairs.length;
  if (!n) {
    return { n: 0, mae: null, rmse: null, bias: null, maxAbs: null, within: tolerances.map(() => null), coverage: 0 };
  }
  let abs = 0;
  let sq = 0;
  let sum = 0;
  let maxAbs = 0;
  const hit = tolerances.map(() => 0);
  for (const p of pairs) {
    const e = p.fc - p.obs;
    const a = Math.abs(e);
    abs += a;
    sq += e * e;
    sum += e;
    if (a > maxAbs) maxAbs = a;
    tolerances.forEach((tol, i) => { if (a <= tol + 1e-9) hit[i] += 1; });
  }
  return {
    n,
    mae: abs / n,
    rmse: Math.sqrt(sq / n),
    bias: sum / n,
    maxAbs,
    within: hit.map((h) => h / n),
    coverage: possibleHours > 0 ? Math.min(1, n / possibleHours) : 0,
  };
}

/**
 * Lestvica po MAE. `best` je null, kadar podatkov ni dovolj za smiselno primerjavo.
 * @param {Record<string, object>} statsByModel
 */
export function rankModels(statsByModel) {
  const rows = Object.entries(statsByModel)
    .filter(([, s]) => s.n > 0)
    .map(([id, s]) => ({ id, ...s }))
    .sort((a, b) => a.mae - b.mae);
  const enough = rows.length >= 2
    && rows.every((r) => r.n >= MIN_COMPARISONS && r.coverage >= MIN_COVERAGE);
  const tie = enough && rows[1].mae - rows[0].mae < 0.05;
  return { rows, best: enough && !tie ? rows[0].id : null, enough, tie };
}

const dayKeyFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Ljubljana' });

/**
 * Dnevna povprečja (lokalni dan) za meritev in modele ter dnevna povprečna napaka.
 * @returns {Array<{day: string, obs: number, fc: Record<string, number>, err: Record<string, number>}>}
 */
export function dailyAggregate(common) {
  const days = new Map();
  for (const [id, pairs] of Object.entries(common)) {
    for (const p of pairs) {
      const k = dayKeyFmt.format(new Date(p.t));
      const d = days.get(k) ?? { obs: new Map(), fc: {}, n: {} };
      d.obs.set(p.t, p.obs);
      const f = d.fc[id] ?? { sum: 0, n: 0 };
      f.sum += p.fc;
      f.n += 1;
      d.fc[id] = f;
      days.set(k, d);
    }
  }
  return [...days.keys()].sort().map((day) => {
    const d = days.get(day);
    const obs = [...d.obs.values()].reduce((s, v) => s + v, 0) / d.obs.size;
    const fc = {};
    const err = {};
    for (const [id, f] of Object.entries(d.fc)) {
      fc[id] = f.sum / f.n;
    }
    // napaka = povprečje (napoved − meritev) po urah, ne razlika dnevnih povprečij
    for (const [id, pairs] of Object.entries(common)) {
      const ofDay = pairs.filter((p) => dayKeyFmt.format(new Date(p.t)) === day);
      if (ofDay.length) err[id] = ofDay.reduce((s, p) => s + (p.fc - p.obs), 0) / ofDay.length;
    }
    return { day, obs, fc, err };
  });
}

const f1 = (v) => v.toFixed(1).replace('.', ',');
const pct = (v) => `${Math.round(v * 100)} %`;

/**
 * Samodejni slovenski povzetek.
 * @param {{ rank: object, names: Record<string,string>, horizonH: number, days: number, unit: string }} p
 */
export function summarize({ rank, names, horizonH, days, unit }) {
  const hz = horizonH === 168 ? '7 dni' : `${horizonH} ur`;
  if (!rank.rows.length) return 'Za izbrano obdobje in horizont ni dovolj skupnih meritev in napovedi.';
  if (!rank.enough) {
    return `Skupnih primerjav je premalo za zanesljivo uvrstitev modelov (najmanj ${MIN_COMPARISONS} ur in ${pct(MIN_COVERAGE)} pokritost). Rezultati spodaj so samo informativni.`;
  }
  const top = rank.rows[0];
  const last = rank.rows[rank.rows.length - 1];
  const parts = [];
  if (rank.tie) {
    parts.push(`V zadnjih ${days} dneh sta pri napovedi ${hz} vnaprej ${names[top.id]} in ${names[rank.rows[1].id]} praktično enako natančna (MAE ${f1(top.mae)} ${unit}).`);
  } else {
    parts.push(`V zadnjih ${days} dneh je bil pri napovedi ${hz} vnaprej najnatančnejši ${names[top.id]} (MAE ${f1(top.mae)} ${unit}), najmanj natančen pa ${names[last.id]} (MAE ${f1(last.mae)} ${unit}).`);
  }
  const biased = rank.rows.filter((r) => Math.abs(r.bias) >= 0.5);
  if (biased.length) {
    parts.push(biased.map((r) => `${names[r.id]} je v povprečju ${r.bias > 0 ? 'previsok' : 'prenizek'} za ${f1(Math.abs(r.bias))} ${unit}`).join('; ') + '.');
  } else {
    parts.push('Sistematičnega odstopanja (bias) večjega od 0,5 °C ni.');
  }
  parts.push(`Znotraj ±1 °C je bilo ${pct(top.within[0])} napovedi najboljšega modela (n = ${top.n}).`);
  return parts.join(' ');
}
