/**
 * Trendi letnih in sezonskih vrednosti – čiste funkcije. Vrsta: [{ year, value }], naraščajoče po letih.
 * Linearna regresija (najmanjši kvadrati), Senov naklon, Mann-Kendallov test s popravkom za
 * avtokorelacijo po Hamed in Rao (1998). Brez ekstrapolacije v prihodnost.
 */
import { periodStats, seasonRange, yearRange } from './klima-stats.js';

export const MIN_TREND_YEARS = 20; // izbira portala
const ok = (v) => v != null && Number.isFinite(v);
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

export function linearFit(rows) {
  if (rows.length < 2) return null;
  const mx = mean(rows.map((r) => r.year)); const my = mean(rows.map((r) => r.value));
  let sxy = 0; let sxx = 0; let syy = 0;
  for (const r of rows) { sxy += (r.year - mx) * (r.value - my); sxx += (r.year - mx) ** 2; syy += (r.value - my) ** 2; }
  if (!sxx) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r2: syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

export function senSlope(rows) {
  const s = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) s.push((rows[j].value - rows[i].value) / (rows[j].year - rows[i].year));
  }
  if (!s.length) return null;
  s.sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Porazdelitvena funkcija standardne normalne porazdelitve (Abramowitz–Stegun 26.2.17). */
export function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}

function ranks(v) {
  const order = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(v.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) out[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return out;
}

/**
 * Popravni faktor variance (Hamed–Rao): avtokorelacija rangov ostankov po odstranitvi Senovega trenda,
 * upoštevani samo statistično značilni zamiki. Faktorja pod 1 ne uporabimo (previdnejša izbira).
 */
export function autocorrFactor(rows, slope) {
  const n = rows.length;
  if (n < 4) return 1;
  const rk = ranks(rows.map((r) => Math.round((r.value - slope * r.year) * 1e8) / 1e8));
  const m = mean(rk);
  const den = rk.reduce((s, x) => s + (x - m) ** 2, 0);
  if (!den) return 1;
  const limit = 1.96 / Math.sqrt(n);
  let sum = 0;
  for (let k = 1; k <= n - 3; k++) {
    let num = 0;
    for (let i = 0; i < n - k; i++) num += (rk[i] - m) * (rk[i + k] - m);
    const r = num / den;
    if (Math.abs(r) > limit) sum += (n - k) * (n - k - 1) * (n - k - 2) * r;
  }
  return Math.max(1, 1 + (2 / (n * (n - 1) * (n - 2))) * sum);
}

export function mannKendall(rows) {
  const n = rows.length;
  if (n < 3) return null;
  let s = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) s += Math.sign(rows[j].value - rows[i].value);
  const ties = new Map();
  for (const r of rows) ties.set(r.value, (ties.get(r.value) ?? 0) + 1);
  let tieSum = 0;
  for (const t of ties.values()) tieSum += t * (t - 1) * (2 * t + 5);
  const factor = autocorrFactor(rows, senSlope(rows));
  const variance = ((n * (n - 1) * (2 * n + 5) - tieSum) / 18) * factor;
  const z = variance > 0 && s !== 0 ? (s - Math.sign(s)) / Math.sqrt(variance) : 0;
  return { s, z, p: 2 * (1 - normalCdf(Math.abs(z))), factor };
}

/** Drseče povprečje zadnjih `win` let (pripisano zadnjemu letu); null, če v oknu manjka leto. */
export function movingAverage(rows, win) {
  return rows.map((r, i) => {
    if (i < win - 1 || r.year - rows[i - win + 1].year !== win - 1) return null;
    return mean(rows.slice(i - win + 1, i + 1).map((x) => x.value));
  });
}

export function trend(rows) {
  const v = rows.filter((r) => ok(r.value));
  if (v.length < MIN_TREND_YEARS) return null;
  const fit = linearFit(v);
  const sen = senSlope(v);
  return { n: v.length, from: v[0].year, to: v.at(-1).year, fit, linearPerDecade: fit.slope * 10, senPerDecade: sen * 10, mk: mannKendall(v) };
}

/** Letne ali sezonske vrednosti polja iz periodStats; samo zaključena in dovolj popolna obdobja. */
export function seriesFor(map, field, season, fromYear, lastKey) {
  const out = [];
  for (let y = fromYear; y <= Number(lastKey.slice(0, 4)); y++) {
    const w = season === 'year' ? yearRange(y) : seasonRange(season, y);
    if (w.to > lastKey) continue;
    const value = periodStats(map, w.from, w.to)[field];
    if (ok(value)) out.push({ year: y, value });
  }
  return out;
}

/** Barve podnebnih črt (modra – bela – rdeča, ColorBrewer RdBu). */
const SCALE = ['#053061', '#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b', '#67001f'];
export function stripeColor(anom, maxAbs) {
  const t = maxAbs > 0 ? Math.max(-1, Math.min(1, anom / maxAbs)) : 0;
  const x = ((t + 1) / 2) * (SCALE.length - 1);
  const i = Math.min(SCALE.length - 2, Math.floor(x));
  const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const a = rgb(SCALE[i]); const b = rgb(SCALE[i + 1]);
  return `#${a.map((c, k) => Math.round(c + (b[k] - c) * (x - i)).toString(16).padStart(2, '0')).join('')}`;
}

/** Odstopi letnih povprečij od normale referenčnega obdobja; null pri < 80 % referenčnih let. */
export function stripes(series, [from, to]) {
  const ref = series.filter((r) => r.year >= from && r.year <= to);
  if (ref.length < Math.ceil((to - from + 1) * 0.8)) return null;
  const normal = mean(ref.map((r) => r.value));
  const rows = series.map((r) => ({ ...r, anom: r.value - normal }));
  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.anom)));
  return { normal, maxAbs, rows: rows.map((r) => ({ ...r, color: stripeColor(r.anom, maxAbs) })) };
}
