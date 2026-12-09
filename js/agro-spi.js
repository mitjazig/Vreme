/**
 * SPI in SPEI – čista matematika (brez DOM-a in omrežja).
 * SPI: McKee, Doesken, Kleist (1993); gama porazdelitev, ničelne padavine z verjetnostjo q (mešana porazdelitev).
 * SPEI: Vicente-Serrano, Beguería, López-Moreno (2010); log-logistična porazdelitev (3 parametri, PWM) nad D = P − ET₀.
 * Vsak koledarski mesec in vsako okno se prilagajata ločeno na referenčnem obdobju.
 */
export const SPI_REF = { from: 1991, to: 2020, minYears: 30 };

const ok = (v) => v != null && Number.isFinite(v);

/* ——— posebne funkcije ——— */
export function lgamma(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x; let t = x + 5.5;
  t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015;
  for (const cj of c) s += cj / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}
export const gammaFn = (x) => Math.exp(lgamma(x));

/** Regularizirana nepopolna gama P(a, x). */
export function gammaP(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a; let sum = 1 / a; let del = sum;
    for (let n = 0; n < 500; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  let b = x + 1 - a; let c = 1 / 1e-300; let d = 1 / b; let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** Inverz standardne normalne porazdelitve (Acklam, rel. napaka < 1,2e-9). */
export function normInv(p) {
  if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5; const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/* ——— SPI (gama) ——— */
/** Ocena parametrov gama (Thom, ML približek) iz pozitivnih vrednosti; null pri premalo/degeneriranih podatkih. */
export function fitGamma(pos) {
  if (pos.length < 3) return null;
  const mean = pos.reduce((a, b) => a + b, 0) / pos.length;
  const lm = pos.reduce((a, b) => a + Math.log(b), 0) / pos.length;
  const A = Math.log(mean) - lm;
  if (!(A > 0)) return null;
  const alpha = (1 + Math.sqrt(1 + 4 * A / 3)) / (4 * A);
  return { alpha, beta: mean / alpha };
}

/** SPI-vrednost x glede na referenčni vzorec (vključno z ničlami). */
export function spiValue(sample, x) {
  const vals = sample.filter(ok);
  if (vals.length < SPI_REF.minYears || !ok(x)) return null;
  const pos = vals.filter((v) => v > 0);
  const q = 1 - pos.length / vals.length;
  if (x <= 0) return normInv(Math.min(Math.max(q, 1e-6), 1 - 1e-6)); // McKee: H(0) = q
  const g = fitGamma(pos);
  if (!g) return null;
  const H = q + (1 - q) * gammaP(g.alpha, x / g.beta);
  return normInv(Math.min(Math.max(H, 1e-6), 1 - 1e-6));
}

/* ——— SPEI (log-logistična, PWM) ——— */
export function fitLogLogistic(sample) {
  const v = sample.filter(ok).sort((a, b) => a - b);
  const N = v.length;
  if (N < SPI_REF.minYears) return null;
  let w0 = 0; let w1 = 0; let w2 = 0;
  for (let i = 0; i < N; i++) {
    const F = (i + 1 - 0.35) / N;
    w0 += v[i]; w1 += (1 - F) * v[i]; w2 += (1 - F) ** 2 * v[i];
  }
  w0 /= N; w1 /= N; w2 /= N;
  const den = 6 * w1 - w0 - 6 * w2;
  if (den === 0) return null;
  const beta = (2 * w1 - w0) / den;
  if (!(beta > 1.0001) || !Number.isFinite(beta)) return null;
  const g1 = gammaFn(1 + 1 / beta); const g2 = gammaFn(1 - 1 / beta);
  const alpha = (w0 - 2 * w1) * beta / (g1 * g2);
  const gamma = w0 - alpha * g1 * g2;
  if (!(alpha > 0) || !Number.isFinite(gamma)) return null;
  return { alpha, beta, gamma };
}
export function speiValue(sample, x) {
  if (!ok(x)) return null;
  const p = fitLogLogistic(sample);
  if (!p) return null;
  const t = x - p.gamma;
  const F = t <= 0 ? 1e-6 : 1 / (1 + (p.alpha / t) ** p.beta);
  return normInv(Math.min(Math.max(F, 1e-6), 1 - 1e-6));
}

/* ——— mesečne vsote in okna ——— */
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Dnevne vrste [{key,p,et0}] → Map 'YYYY-MM' → {p, et0, d (P−ET₀), n, total, complete}. */
export function monthlyTotals(days, minCoverage = 0.9) {
  const by = new Map();
  for (const d of days) {
    const m = d.key.slice(0, 7);
    const o = by.get(m) ?? { p: 0, et0: 0, n: 0, total: dim(Number(m.slice(0, 4)), Number(m.slice(5))) };
    if (ok(d.p) && ok(d.et0)) { o.p += d.p; o.et0 += d.et0; o.n += 1; }
    by.set(m, o);
  }
  for (const o of by.values()) { o.d = o.p - o.et0; o.complete = o.n >= o.total * minCoverage; }
  return by;
}
export const monthKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
export function shiftMonth(key, n) {
  const y = Number(key.slice(0, 4)); const m = Number(key.slice(5)) - 1 + n;
  return monthKey(y + Math.floor(m / 12), ((m % 12) + 12) % 12 + 1);
}

/** Vsota polja v oknu `scale` mesecev, ki se konča z mesecem `endKey`; null, če kateri mesec ni popoln. */
export function windowSum(monthly, endKey, scale, field) {
  let s = 0;
  for (let i = 0; i < scale; i++) {
    const o = monthly.get(shiftMonth(endKey, -i));
    if (!o || !o.complete) return null;
    s += o[field];
  }
  return s;
}

/**
 * SPI/SPEI za okno `scale` mesecev, ki se konča z `endKey`; referenca = ista koledarska okna v letih SPI_REF.
 * @returns {{value:number|null, reason?:string, x:number|null}}
 */
export function indexAt(monthly, endKey, scale, kind) {
  const field = kind === 'spi' ? 'p' : 'd';
  const x = windowSum(monthly, endKey, scale, field);
  if (x == null) return { value: null, x: null, reason: 'incomplete' };
  const mm = Number(endKey.slice(5));
  const sample = [];
  for (let y = SPI_REF.from; y <= SPI_REF.to; y++) {
    const s = windowSum(monthly, monthKey(y, mm), scale, field);
    if (s != null) sample.push(s);
  }
  if (sample.length < SPI_REF.minYears) return { value: null, x, reason: 'reference' };
  const value = kind === 'spi' ? spiValue(sample, x) : speiValue(sample, x);
  return value == null ? { value: null, x, reason: 'fit' } : { value, x };
}

/** Zadnjih `count` mesecev do `endKey` (vključno). */
export function indexSeries(monthly, endKey, scale, kind, count = 24) {
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const k = shiftMonth(endKey, -i);
    out.push({ key: k, ...indexAt(monthly, k, scale, kind) });
  }
  return out;
}

/** Zadnji popoln mesec glede na dnevno vrsto (mesec, ki je v celoti pred `todayKey`). */
export function lastCompleteMonth(todayKey) {
  return shiftMonth(todayKey.slice(0, 7), -1);
}

/** Razredi po McKee idr. (1993); meje so enake za SPI in SPEI. */
export const CLASSES = [
  { min: 2, id: 'xwet', label: 'Skrajno vlažno' },
  { min: 1.5, id: 'vwet', label: 'Zelo vlažno' },
  { min: 1, id: 'mwet', label: 'Zmerno vlažno' },
  { min: -0.99999, id: 'normal', label: 'Približno običajno' },
  { min: -1.5, id: 'mdry', label: 'Zmerno suho' },
  { min: -2, id: 'sdry', label: 'Zelo suho' },
  { min: -Infinity, id: 'xdry', label: 'Skrajno suho' },
];
export function classify(v) {
  if (!ok(v)) return null;
  if (v >= 2) return CLASSES[0];
  if (v >= 1.5) return CLASSES[1];
  if (v >= 1) return CLASSES[2];
  if (v > -1) return CLASSES[3];
  if (v > -1.5) return CLASSES[4];
  if (v > -2) return CLASSES[5];
  return CLASSES[6];
}
