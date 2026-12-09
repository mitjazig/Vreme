// Testi SPI/SPEI. Zagon: node tests/agro-spi.test.mjs
import assert from 'node:assert/strict';
import { lgamma, gammaFn, gammaP, normInv, fitGamma, spiValue, fitLogLogistic, speiValue, monthlyTotals, monthKey, shiftMonth, windowSum, indexAt, indexSeries, lastCompleteMonth, classify, SPI_REF } from '../js/agro-spi.js';

const near = (a, b, e = 1e-6, m = '') => assert.ok(Math.abs(a - b) < e, `${m} ${a} ≠ ${b}`);

// posebne funkcije (znane vrednosti)
near(lgamma(5), Math.log(24), 1e-9); near(gammaFn(0.5), Math.sqrt(Math.PI), 1e-9);
near(gammaP(1, 1), 1 - Math.exp(-1), 1e-10); near(gammaP(0.5, 1), 0.8427007929, 1e-8);
near(gammaP(2, 3), 1 - 4 * Math.exp(-3), 1e-10); near(gammaP(5, 5), 0.5595067149, 1e-8); assert.equal(gammaP(2, 0), 0);
near(normInv(0.975), 1.959963985, 1e-7); near(normInv(0.5), 0, 1e-12); near(normInv(0.8413447461), 1, 1e-7); near(normInv(0.1), -normInv(0.9), 1e-9);

// gama: vzorec iz eksponentne porazdelitve (alpha=1) → ocena ≈ 1
const N = 30;
const expo = Array.from({ length: N }, (_, i) => -Math.log(1 - (i + 0.5) / N) * 40);
const g = fitGamma(expo); assert.ok(Math.abs(g.alpha - 1) < 0.15, `alpha ${g.alpha}`);
const med = spiValue(expo, Math.log(2) * 40); assert.ok(Math.abs(med) < 0.15, `SPI mediana ${med}`);
assert.ok(spiValue(expo, 200) > 1.5); assert.ok(spiValue(expo, 5) < -1); assert.ok(spiValue(expo, 100) > spiValue(expo, 50));
assert.equal(spiValue(expo.slice(0, 10), 40), null); // premalo let
// ničelne padavine: veliko ničel → ničla ni ekstremno suha (H = q)
const withZeros = [...Array(10).fill(0), ...expo.slice(0, 20)];
const z0 = spiValue(withZeros, 0); near(z0, normInv(10 / 30), 1e-9); assert.ok(spiValue(withZeros, 30) > z0);

// log-logistična: kvantilni vzorec iz LL(alpha=60, beta=5, gamma=-30)
const LL = { alpha: 60, beta: 5, gamma: -30 };
const q = (F) => LL.gamma + LL.alpha * (F / (1 - F)) ** (1 / LL.beta);
const llSample = Array.from({ length: N }, (_, i) => q((i + 1 - 0.35) / N));
const fit = fitLogLogistic(llSample);
assert.ok(Math.abs(fit.beta - 5) < 0.8 && Math.abs(fit.alpha - 60) < 8, JSON.stringify(fit));
near(speiValue(llSample, q(0.5)), 0, 0.08); near(speiValue(llSample, q(0.8413)), 1, 0.25);
near(speiValue(llSample, q(0.9)) + speiValue(llSample, q(0.1)), 0, 0.5);
assert.ok(speiValue(llSample, -500) < -2.5 || speiValue(llSample, -500) === normInv(1e-6)); // pod spodnjo mejo je omejeno, ne NaN
assert.equal(fitLogLogistic(llSample.slice(0, 5)), null);

// mesečne vsote in okna: sintetično 31 let (1990–2020) + 2021–2022
const days = [];
const addMonth = (y, m, pDay, eDay, skip = 0) => {
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (let d = 1; d <= n - skip; d++) days.push({ key: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, p: pDay, et0: eDay });
};
for (let y = 1991; y <= 2022; y++) for (let m = 1; m <= 12; m++) addMonth(y, m, 2 + ((y * 7 + m * 3) % 11) * 0.2, 1.5);
const mt = monthlyTotals(days);
assert.equal(mt.get('2020-02').total, 29); assert.equal(mt.get('2021-02').total, 28); assert.equal(mt.get('2021-02').n, 28);
assert.equal(shiftMonth('2022-01', -1), '2021-12'); assert.equal(shiftMonth('2022-12', 1), '2023-01'); assert.equal(shiftMonth('2022-03', -14), '2021-01');
near(windowSum(mt, '2022-03', 3, 'p'), mt.get('2022-01').p + mt.get('2022-02').p + mt.get('2022-03').p, 1e-9);
// nepopoln mesec → okno null
const inc = new Map(mt); inc.set('2022-02', { ...mt.get('2022-02'), complete: false });
assert.equal(windowSum(inc, '2022-03', 3, 'p'), null);
assert.equal(indexAt(inc, '2022-03', 3, 'spi').reason, 'incomplete');
// SPI/SPEI: povprečen mesec ≈ 0, zelo moker pozitiven, zelo suh negativen
const ref = indexAt(mt, '2022-06', 1, 'spi'); assert.ok(Number.isFinite(ref.value) && Math.abs(ref.value) < 3);
const wet = new Map(mt); wet.set('2022-06', { ...mt.get('2022-06'), p: mt.get('2022-06').p * 4 + 100, d: 999 });
const dry = new Map(mt); dry.set('2022-06', { ...mt.get('2022-06'), p: 0.01, d: -300 });
assert.ok(indexAt(wet, '2022-06', 1, 'spi').value > 1.5); assert.ok(indexAt(dry, '2022-06', 1, 'spi').value < -1.5);
assert.ok(indexAt(dry, '2022-06', 1, 'spei').value < -1.5); assert.ok(indexAt(wet, '2022-06', 1, 'spei').value > 1.5);
// premalo referenčnih let → ni vrednosti
const shortDays = days.filter((d) => d.key >= '2005-01-01');
const sm = monthlyTotals(shortDays);
assert.equal(indexAt(sm, '2022-06', 3, 'spi').reason, 'reference'); assert.equal(indexAt(sm, '2022-06', 3, 'spei').value, null);
// serija
const ser = indexSeries(mt, '2022-12', 3, 'spi', 24); assert.equal(ser.length, 24); assert.equal(ser[23].key, '2022-12'); assert.equal(ser[0].key, '2021-01');
// zadnji popoln mesec
assert.equal(lastCompleteMonth('2026-12-09'), '2026-11'); assert.equal(lastCompleteMonth('2027-01-03'), '2026-12');

// razredi (meje McKee)
const cls = (v) => classify(v).id;
assert.equal(cls(2), 'xwet'); assert.equal(cls(1.99), 'vwet'); assert.equal(cls(1.5), 'vwet'); assert.equal(cls(1), 'mwet'); assert.equal(cls(0.99), 'normal');
assert.equal(cls(0), 'normal'); assert.equal(cls(-0.99), 'normal'); assert.equal(cls(-1), 'mdry'); assert.equal(cls(-1.49), 'mdry');
assert.equal(cls(-1.5), 'sdry'); assert.equal(cls(-1.99), 'sdry'); assert.equal(cls(-2), 'xdry'); assert.equal(classify(null), null);
assert.equal(SPI_REF.from, 1991); assert.equal(SPI_REF.to, 2020);
console.log('agro-spi: vsi testi uspešni');
