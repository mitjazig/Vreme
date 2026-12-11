/** Besedilni povzetek, razlaga lestvice in združevanje napak – čiste funkcije. Trditve izhajajo samo iz izračunov. */
import { PARAMS, LIMITS } from './verif-config.js';
import { angleDiff } from './verif-metrics.js';
import { localDateKey } from './alerts-engine.js';

const HOUR = 3600_000;
export const num = (v, d = 1) => (v == null ? '–' : v.toFixed(d).replace('.', ','));
export const pct = (v) => (v == null ? '–' : `${Math.round(v * 100)} %`);
const digits = (id) => (PARAMS[id].kind === 'direction' || id === 'rh' ? 0 : 1);
export const withUnit = (id, v) => (v == null ? '–' : `${num(v, digits(id))}${PARAMS[id].unit === '°' ? '°' : ` ${PARAMS[id].unit}`}`);

const REASON = {
  models: 'podatke ima premalo modelov',
  count: `skupnih primerjav je premalo (najmanj ${LIMITS.minHours} ur oziroma ${LIMITS.minDays} dni)`,
  coverage: `pokritost je pod ${Math.round(LIMITS.minCoverage * 100)} %`,
  events: `deževnih dni je premalo (najmanj ${LIMITS.minEvents})`,
};

/** Zakaj je (ali ni) kateri model prvi. */
export function explain(result, names) {
  const { rank, param, count, daily } = result;
  const p = PARAMS[param];
  const [a, b] = rank.rows;
  if (!a) return 'Za izbrano obdobje in horizont ni skupnih meritev in napovedi.';
  if (!rank.enough) return `Najboljšega modela ne razglašamo: ${REASON[rank.reason]}. Številke so samo informativne.`;
  const unit = daily ? 'dneh' : 'urah';
  if (p.kind === 'rainEvent') {
    const detail = (r) => `${names[r.id]} je zaznal ${r.hits} od ${r.events} deževnih dni (lažnih alarmov: ${r.falseAlarms}), CSI ${num(r.csi, 2)}`;
    return rank.tie
      ? `Prva dva modela sta praktično izenačena na istih ${count} dneh: ${detail(a)}; ${detail(b)}.`
      : `${names[a.id]} je prvi, ker ima najvišji CSI na istih ${count} dneh: ${detail(a)}; ${detail(b)}.`;
  }
  if (rank.tie) return `${names[a.id]} in ${names[b.id]} sta praktično izenačena: povprečna napaka ${withUnit(param, a.mae)} in ${withUnit(param, b.mae)} na istih ${count} ${unit}.`;
  let text = `${names[a.id]} je prvi, ker ima na istih ${count} ${unit} najmanjšo povprečno napako: ${withUnit(param, a.mae)} (naslednji, ${names[b.id]}, ${withUnit(param, b.mae)}).`;
  if (a.rmse > b.rmse) text += ` Velike napake pa ima pogostejše kot ${names[b.id]} (RMSE ${withUnit(param, a.rmse)} proti ${withUnit(param, b.rmse)}).`;
  return text;
}

/** Prag (°C), nad katerim sistematično odstopanje temperature omenimo. */
const BIAS_NOTE = 0.5;

/**
 * Povzetek čez več parametrov. Parametre z opombo o merilni težavi (tlak) in smer vetra izpusti.
 * @param {Record<string, object>} results – param → analyze()
 */
export function summarize(results, names, periodText, horizonLabel) {
  const parts = [];
  const subjects = [['temp', 'temperature'], ['rh', 'relativne vlažnosti'], ['wind', 'hitrosti vetra'], ['rain', 'dnevne količine padavin'], ['rainEvent', 'pojava padavin']];
  for (const [id, what] of subjects) {
    const caveat = PARAMS[id].sheltered ? ' Pri tem upoštevajte, da je postaja v zavetrju.' : '';
    const r = results[id];
    if (!r?.rank.enough) continue;
    const [a] = r.rank.rows;
    const score = id === 'rainEvent' ? `CSI ${num(a.csi, 2)}` : `povprečna napaka ${withUnit(id, a.mae)}`;
    parts.push(r.rank.tie
      ? `Pri napovedi ${what} sta ${names[a.id]} in ${names[r.rank.rows[1].id]} praktično izenačena (${score}).`
      + caveat
      : `Pri napovedi ${what} je bil najnatančnejši ${names[a.id]} (${score}).` + caveat);
  }
  if (!parts.length) return `${periodText} (napoved ${horizonLabel} vnaprej) ni dovolj podatkov za zanesljive ugotovitve.`;
  const temp = results.temp;
  const bias = temp?.rank.enough
    ? temp.rank.rows.filter((r) => Math.abs(r.bias) >= BIAS_NOTE)
      .map((r) => `${names[r.id]} je temperaturo v povprečju ${r.bias > 0 ? 'precenjeval' : 'podcenjeval'} za ${withUnit('temp', Math.abs(r.bias))}`)
    : [];
  if (bias.length) parts.push(`${bias.join('; ')}.`);
  return `${periodText} (napoved ${horizonLabel} vnaprej): ${parts.join(' ').replace(/^Pri/, 'pri')}`;
}

/** Ključ časovnega koša: 'hour' (ms), 'day', 'month' ali 'hourOfDay' (lokalna ura). */
const hourFmt = new Intl.DateTimeFormat('sl-SI', { timeZone: 'Europe/Ljubljana', hour: 'numeric', hourCycle: 'h23' });
export function bucketKey(t, mode) {
  if (typeof t === 'string') return mode === 'month' ? t.slice(0, 7) : t; // dnevni pari
  if (mode === 'hour') return Math.round(t / HOUR) * HOUR;
  if (mode === 'hourOfDay') return parseInt(hourFmt.format(t), 10);
  const day = localDateKey(t);
  return mode === 'month' ? day.slice(0, 7) : day;
}

/**
 * Povprečja po koših za meritev, napovedi in napako (napoved − meritev).
 * @returns {{ keys: Array, obs: number[], fc: Record<string, number[]>, err: Record<string, number[]> }}
 */
export function aggregate(result, mode) {
  const direction = PARAMS[result.param].kind === 'direction';
  const ids = Object.keys(result.pairs);
  const buckets = new Map();
  for (const id of ids) {
    for (const x of result.pairs[id]) {
      const k = bucketKey(x.t, mode);
      if (!buckets.has(k)) buckets.set(k, {});
      const b = buckets.get(k);
      const s = b[id] ?? (b[id] = { n: 0, obs: 0, fc: 0, err: 0 });
      s.n += 1;
      s.obs += x.obs;
      s.fc += x.fc;
      s.err += direction ? Math.abs(angleDiff(x.fc, x.obs)) : x.fc - x.obs;
    }
  }
  const keys = [...buckets.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const avg = (k, id, f) => { const s = buckets.get(k)[id]; return s ? s[f] / s.n : null; };
  return {
    keys,
    obs: keys.map((k) => avg(k, ids[0], 'obs')), // skupni nabor: meritev je za vse modele enaka
    fc: Object.fromEntries(ids.map((id) => [id, keys.map((k) => avg(k, id, 'fc'))])),
    err: Object.fromEntries(ids.map((id) => [id, keys.map((k) => avg(k, id, 'err'))])),
  };
}
