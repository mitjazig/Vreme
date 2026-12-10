// Testi klimatološke statistike (10A). Zagon: node tests/klima.test.mjs
import assert from 'node:assert/strict';
import * as K from '../js/klima-stats.js';
import { addDays } from '../js/agro-water.js';

const near = (a, b, e = 1e-9) => assert.ok(a != null && Math.abs(a - b) < e, `${a} ≠ ${b}`);
const gen = (from, to, f) => { const out = []; for (let k = from; k <= to; k = addDays(k, 1)) out.push({ key: k, ...f(k) }); return out; };
const yr = (k) => Number(k.slice(0, 4));

// Popolna vrsta 1990–2022: v referenci T = 10, P = 2 mm/dan; leto 2021: T = 12, P = 1; 2022: T = 9, P = 4
const days = gen('1990-01-01', '2022-06-15', (k) => {
  const t = yr(k) === 2021 ? 12 : yr(k) === 2022 ? 9 : 10;
  const p = yr(k) === 2021 ? 1 : yr(k) === 2022 ? 4 : 2;
  return { tmean: t, tmax: t + 5, tmin: t - 5, p };
});
const { map } = K.cleanDays(days);
const REF = [1991, 2020];
assert.equal(K.lastDataKey(map), '2022-06-15');

// anomalije temperature in padavin
{
  const c = K.compare(map, { ...K.yearRange(2021), year: 2021 }, REF);
  near(c.cur.tmean, 12); near(c.ref.norm.tmean, 10); near(c.anom.tmean, 2);
  near(c.cur.precip, 365); near(c.ref.norm.precip, (22 * 730 + 8 * 732) / 30); // 8 prestopnih let v 1991–2020
  near(c.pct, 365 / c.ref.norm.precip * 100);
  assert.equal(c.rank.tmean, 100); assert.equal(c.rank.precip, 0);
}
// prestopna leta
assert.equal(K.isLeap(2000), true); assert.equal(K.isLeap(1900), false); assert.equal(K.periodStats(map, '2020-01-01', '2020-12-31').days, 366);
assert.equal(K.monthDays(2024, 2), 29); assert.equal(K.monthDays(2023, 2), 28);
assert.deepEqual(K.shiftWindow({ from: '2024-02-01', to: '2024-02-29' }, -1), { from: '2023-02-01', to: '2023-02-28' });
assert.deepEqual(K.shiftWindow({ from: '2023-02-01', to: '2023-02-28' }, 1), { from: '2024-02-01', to: '2024-02-29' });

// meteorološka zima čez dve leti
assert.equal(K.seasonOf('2025-12-05').year, 2026); assert.equal(K.seasonOf('2026-01-05').id, 'DJF'); assert.equal(K.seasonOf('2026-03-01').id, 'MAM');
assert.deepEqual(K.seasonRange('DJF', 2026), { from: '2025-12-01', to: '2026-02-28' });
assert.deepEqual(K.seasonRange('DJF', 2024), { from: '2023-12-01', to: '2024-02-29' });
{
  const w = K.toDateWindows('2022-01-10');
  assert.equal(w.season.from, '2021-12-01'); assert.equal(w.season.year, 2022);
  const c = K.compare(map, w.season, REF);
  assert.equal(c.cur.days, 41); near(c.cur.tmean, (31 * 12 + 10 * 9) / 41); near(c.ref.norm.tmean, 10); // referenca 1991 uporabi dec 1990
}

// nepopolno leto se primerja samo z istim delom leta
{
  const w = K.toDateWindows('2022-06-15');
  const c = K.compare(map, w.year, REF);
  assert.equal(c.cur.days, 166); near(c.cur.precip, 664); near(c.ref.norm.precip, (22 * 332 + 8 * 334) / 30); near(c.anom.tmean, -1);
  const s = K.annualSeries(map, REF, 1991, '2022-06-15');
  assert.equal(s.at(-1).year, 2021); // 2022 ni celo leto
  const same = K.annualSeries(map, REF, 1991, '2022-06-15', '06-15');
  assert.equal(same.at(-1).year, 2022); near(same.at(-1).tAnom, -1);
}
// razvrstitev z izenačenjem
{
  const r = K.ranked([{ year: 1, v: 5 }, { year: 2, v: 7 }, { year: 3, v: 5 }, { year: 4, v: null }], 'v');
  assert.deepEqual(r.map((x) => [x.year, x.place]), [[2, 1], [1, 2], [3, 2]]);
}
near(K.percentileRank([1, 2, 3, 4], 3), 62.5); assert.equal(K.percentileRank([], 1), null);
assert.equal(K.percentOfNormal(5, 0), null); assert.equal(K.anomaly(null, 3), null);

// manjkajoči dnevi: WMO pravilo (≤10 skupaj, ≤4 zaporedno); padavine zahtevajo vse dni
const without = (keys) => { const m = new Map(map); for (const k of keys) m.delete(k); return m; };
{
  const four = without(['2021-05-01', '2021-05-02', '2021-05-03', '2021-05-04']);
  const s = K.periodStats(four, '2021-05-01', '2021-05-31');
  near(s.tmean, 12); assert.equal(s.precip, null); assert.equal(s.drySpell, null); assert.equal(s.hot, null); assert.equal(s.precipDays, 27);
  const five = without(['2021-05-01', '2021-05-02', '2021-05-03', '2021-05-04', '2021-05-05']);
  assert.equal(K.periodStats(five, '2021-05-01', '2021-05-31').tmean, null);
  const eleven = without(Array.from({ length: 11 }, (_, i) => `2021-05-${String(i * 2 + 1).padStart(2, '0')}`));
  assert.equal(K.periodStats(eleven, '2021-05-01', '2021-05-31').tmean, null);
}
// premalo referenčnih let → ni normale
{
  const short = K.cleanDays(days.filter((d) => d.key >= '2005-01-01')).map;
  const c = K.compare(short, { ...K.monthRange(2021, 5), year: 2021 }, REF);
  assert.equal(c.ref.norm.tmean, null); assert.equal(c.anom.tmean, null); assert.equal(c.pct, null);
  // druga referenčna doba z dovolj leti
  near(K.compare(short, { ...K.monthRange(2021, 5), year: 2021 }, [2006, 2020]).anom.tmean, 2);
}
// značilni dnevi, suho in mokro obdobje, ekstremi
{
  const m = K.cleanDays([
    { key: '2021-07-01', tmean: 27, tmax: 35.2, tmin: 20, p: 0 }, { key: '2021-07-02', tmean: 25, tmax: 30, tmin: 19.9, p: 0.9 },
    { key: '2021-07-03', tmean: 24, tmax: 29.9, tmin: 21, p: 0 }, { key: '2021-07-04', tmean: 20, tmax: 25, tmin: 15, p: 80 },
    { key: '2021-07-05', tmean: 18, tmax: 24, tmin: 12, p: 1 }, { key: '2021-07-06', tmean: -2, tmax: -0.1, tmin: -5, p: 0 },
  ]).map;
  const s = K.periodStats(m, '2021-07-01', '2021-07-06');
  assert.equal(s.hot, 2); assert.equal(s.warm, 4); assert.equal(s.tropical, 2); assert.equal(s.frost, 1); assert.equal(s.ice, 1);
  assert.equal(s.wetDays, 2); assert.equal(s.drySpell, 3); assert.equal(s.wetSpell, 2); near(s.precip, 81.9);
  assert.deepEqual(s.maxP, { value: 80, key: '2021-07-04' }); assert.deepEqual(s.maxT, { value: 35.2, key: '2021-07-01' });
}
// čiščenje: podvojeni in neveljavni zapisi
{
  const c = K.cleanDays([{ key: 'a', tmean: 99, tmax: 1, tmin: 5, p: -1 }, { key: 'a', tmean: 1, tmax: 1, tmin: 1, p: 1 }]);
  assert.equal(c.duplicates, 1); assert.equal(c.invalid, 4); assert.equal(c.map.get('a').p, null); assert.equal(c.map.get('a').tmean, null);
}
// mesečne in sezonske anomalije
{
  const mm = K.monthlyAnomalies(map, 2022, REF, '2022-06-15');
  assert.equal(mm.length, 6); assert.equal(mm[5].partial, true); assert.equal(mm[0].partial, false); near(mm[2].anom.tmean, -1);
  const ss = K.seasonalAnomalies(map, REF, '2022-06-15', 4);
  assert.deepEqual(ss.map((s) => `${s.id}${s.year}`), ['JJA2021', 'SON2021', 'DJF2022', 'MAM2022']);
}
// dnevne in kumulativne vrednosti
{
  near(K.dayNormal(map, '2022-03-01', REF), 10);
  const d = K.dailyAnomalies(map, '2022-01-01', '2022-01-10', REF);
  near(d[0].value, -1); near(d.at(-1).cumulative, -10);
  const c = K.cumulativePrecip(map, 2022, '2022-06-15', REF);
  near(c[9].current, 40); near(c[9].normal, 20); assert.equal(c.at(-1).current, null); near(c.at(-1).normal, (22 * 730 + 8 * 732) / 30);
  const hole = K.cumulativePrecip(without(['2022-01-05']), 2022, '2022-06-15', REF);
  near(hole[3].current, 16); assert.equal(hole[4].current, null); assert.equal(hole[20].current, null);
}
console.log('klima: vsi testi uspešni');
