// Testi trendov in podnebnih črt (10C). Zagon: node tests/klima-10c.test.mjs
import assert from 'node:assert/strict';
import * as T from '../js/klima-trends.js';
import { addDays } from '../js/agro-water.js';

const near = (a, b, e = 1e-9) => assert.ok(a != null && Math.abs(a - b) < e, `${a} ≠ ${b}`);
const rows = (vals, from = 2000) => vals.map((value, i) => ({ year: from + i, value }));

// popolnoma linearna vrsta: 0,03 na leto
const lin = rows(Array.from({ length: 30 }, (_, i) => 10 + 0.03 * i), 1991);
{
  const t = T.trend(lin);
  near(t.linearPerDecade, 0.3); near(t.senPerDecade, 0.3); near(t.fit.r2, 1);
  assert.equal(t.mk.s, 435); assert.ok(t.mk.p < 0.001);
}
// Senov naklon je odporen na osamelec, linearni ni
{
  const v = rows([1, 2, 3, 4, 100]);
  near(T.senSlope(v), 1); assert.ok(T.linearFit(v).slope > 10);
}
// Mann-Kendall brez avtokorelacije, ročni izračun: n=5 naraščajoče, S=10, var=50/3
{
  const m = T.mannKendall(rows([1, 2, 3, 4, 5]));
  assert.equal(m.s, 10);
  near(m.z, 9 / Math.sqrt((50 / 3) * m.factor));
}
// konstantna vrsta: ni trenda
{
  const m = T.mannKendall(rows(Array(25).fill(7)));
  assert.equal(m.s, 0); near(m.p, 1, 1e-6);
}
near(T.normalCdf(1.96), 0.975, 1e-4); near(T.normalCdf(-1.96), 0.025, 1e-4); near(T.normalCdf(0), 0.5, 1e-6);
// močno avtokorelirana vrsta poveča varianco (faktor > 1)
{
  const v = rows(Array.from({ length: 40 }, (_, i) => Math.sin(i / 4)));
  assert.ok(T.autocorrFactor(v, T.senSlope(v)) > 1.5);
}
// prekratka vrsta
assert.equal(T.trend(lin.slice(0, 19)), null);
// drseče povprečje: luknja v letih
{
  const m = T.movingAverage(rows([1, 2, 3, 4, 5, 6]), 5);
  assert.deepEqual(m, [null, null, null, null, 3, 4]);
  const holes = rows([1, 2, 3, 4, 5, 6]).filter((r) => r.year !== 2002);
  assert.ok(T.movingAverage(holes, 5).every((x) => x === null));
}
// vrste iz dnevnih podatkov: nedokončano leto izpuščeno
{
  const map = new Map();
  for (let k = '1999-12-01'; k <= '2002-06-30'; k = addDays(k, 1)) map.set(k, { key: k, tmean: Number(k.slice(0, 4)) - 1990, tmax: 20, tmin: 5, p: 1 });
  const s = T.seriesFor(map, 'tmean', 'year', 2000, '2002-06-30');
  assert.deepEqual(s.map((r) => r.year), [2000, 2001]); near(s[0].value, 10);
  assert.deepEqual(T.seriesFor(map, 'precip', 'DJF', 2000, '2002-06-30').map((r) => r.value), [91, 90, 90]);
}
// podnebne črte
{
  const s = T.stripes(lin, [1991, 2020]);
  near(s.rows[0].anom, -0.435); near(s.rows.at(-1).anom, 0.435);
  assert.equal(s.rows[0].color, '#053061'); assert.equal(s.rows.at(-1).color, '#67001f');
  assert.equal(T.stripeColor(0, 1), '#f7f7f7');
  assert.equal(T.stripes(lin, [1961, 1990]), null);
}
console.log('klima-10c: vsi testi uspešni');
