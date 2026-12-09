// Testi kombinirane napovedi 6A. Zagon: node tests/combined.test.mjs
import assert from 'node:assert/strict';
import { combineValues, combineHourly, combineDaily, agreementCategory, equalWeights, modelHorizons, isStale, currentHour } from '../js/combined.js';
import { zonedMs } from '../js/alerts-engine.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

// 1) Dobro ujemanje treh modelov: povprečje, min, max, razpon, uteži 100 %
{
  const r = combineValues({ ECMWF: 10, ICON: 10.5, GFS: 11 });
  near(r.value, 10.5); assert.equal(r.min, 10); assert.equal(r.max, 11); near(r.range, 1);
  assert.equal(r.n, 3); assert.equal(r.multi, true);
  assert.equal(r.agreement.label, 'Visoko soglasje');
  near(Object.values(r.weights).reduce((a, b) => a + b, 0), 100);
}
// 2) Velike razlike: razpon ni skrit, kategorija »veliko neskladje«
{
  const r = combineValues({ ECMWF: 4, ICON: 11, GFS: 5 });
  assert.equal(r.max - r.min, 7); assert.equal(r.agreement.label, 'Veliko neskladje');
  assert.equal(r.max, 11, 'skrajna vrednost ostane vidna v razponu');
}
// 3) Manjkajoč model: povprečje preostalih, n = 2
{
  const r = combineValues({ ECMWF: 10, ICON: null, GFS: 12 });
  assert.equal(r.n, 2); near(r.value, 11); assert.deepEqual(r.names, ['ECMWF', 'GFS']);
  near(r.weights.ECMWF, 50);
}
// 4) En sam model: ni označen kot večmodelska kombinacija
{
  const r = combineValues({ ECMWF: null, ICON: null, GFS: 9 });
  assert.equal(r.n, 1); assert.equal(r.multi, false); assert.equal(r.method, 'en model'); assert.equal(r.agreement, null); assert.equal(r.value, 9);
}
// 5) Noben model
assert.equal(combineValues({ A: null, B: undefined, C: NaN }), null);
// 6) Kategorije na mejah (≤ meja = boljša)
assert.equal(agreementCategory(1.5).index, 0); assert.equal(agreementCategory(1.51).index, 1);
assert.equal(agreementCategory(3).index, 1); assert.equal(agreementCategory(5).index, 2); assert.equal(agreementCategory(5.01).index, 3);
// 7) Uteži: vsota 100 za 1–5 modelov
for (let n = 1; n <= 5; n++) near(Object.values(equalWeights(Array.from({ length: n }, (_, i) => `m${i}`))).reduce((a, b) => a + b, 0), 100);

// 8) Urna vrsta in horizonti: ICON se konča prej
{
  const t0 = Date.UTC(2026, 5, 1, 0);
  const times = Array.from({ length: 10 }, (_, i) => t0 + i * 3600_000);
  const models = { ECMWF: times.map((_, i) => 10 + i), ICON: times.map((_, i) => (i < 6 ? 11 + i : null)), GFS: times.map((_, i) => 9 + i) };
  const h = combineHourly({ times, models });
  assert.equal(h[0].n, 3); assert.equal(h[9].n, 2); assert.equal(h[9].multi, true);
  near(h[2].value, (12 + 13 + 11) / 3);
  const hz = modelHorizons(times, models);
  assert.equal(hz.ICON, times[5]); assert.equal(hz.ECMWF, times[9]);
  assert.equal(currentHour(h, t0 + 2.5 * 3600_000).t, times[2]);
}

// 9) Dnevna napoved: lokalni dan, ekstremi po modelih, nato povprečje ekstremov
{
  const key = '2026-06-10';
  const start = zonedMs(key, 0); // lokalna polnoč
  const times = Array.from({ length: 24 }, (_, i) => start + i * 3600_000);
  const mk = (min, max) => times.map((_, i) => (i === 15 ? max : i === 4 ? min : (min + max) / 2));
  const d = combineDaily({ times, models: { ECMWF: mk(12, 24), ICON: mk(13, 26), GFS: mk(11, 22) } })[0];
  assert.equal(d.key, key); assert.equal(d.n, 3);
  near(d.tmax, 24); near(d.tmin, 12);
  assert.equal(d.tmaxMin, 22); assert.equal(d.tmaxMax, 26);
  assert.equal(d.agreement.label, 'Majhno soglasje'); // razpon tmax 4 °C (3 < 4 ≤ 5)
}
// 10) Model z < 80 % ur ni vštet; če ostane eden → ni večmodelsko
{
  const start = zonedMs('2026-06-10', 0);
  const times = Array.from({ length: 24 }, (_, i) => start + i * 3600_000);
  const full = times.map(() => 15);
  const half = times.map((_, i) => (i < 10 ? 20 : null));
  const d = combineDaily({ times, models: { ECMWF: full, ICON: half, GFS: times.map(() => null) } })[0];
  assert.equal(d.n, 1); assert.equal(d.multi, false); assert.equal(d.agreement, null); near(d.tmax, 15);
}
// 11) DST: 25. 10. 2026 ima 25 ur, 28. 3. 2027 ima 23 ur – dan se ne preseka
{
  const s1 = zonedMs('2026-10-25', 0); const e1 = zonedMs('2026-10-26', 0);
  assert.equal((e1 - s1) / 3600_000, 25);
  const times = Array.from({ length: 25 }, (_, i) => s1 + i * 3600_000);
  const d = combineDaily({ times, models: { A: times.map(() => 10), B: times.map(() => 12) } });
  assert.equal(d.length, 1); assert.equal(d[0].hours, 25); near(d[0].tmax, 11);
  const s2 = zonedMs('2027-03-28', 0); const e2 = zonedMs('2027-03-29', 0);
  assert.equal((e2 - s2) / 3600_000, 23);
  const t2 = Array.from({ length: 23 }, (_, i) => s2 + i * 3600_000);
  assert.equal(combineDaily({ times: t2, models: { A: t2.map(() => 5), B: t2.map(() => 6) } })[0].hours, 23);
}
// 12) fromKey in omejitev števila dni
{
  const start = zonedMs('2026-06-01', 0);
  const times = Array.from({ length: 24 * 10 }, (_, i) => start + i * 3600_000);
  const d = combineDaily({ times, models: { A: times.map(() => 1), B: times.map(() => 2) } }, { fromKey: '2026-06-03', days: 7 });
  assert.equal(d.length, 7); assert.equal(d[0].key, '2026-06-03');
}
// 13) Zastarelost
{
  assert.equal(isStale(null), true);
  assert.equal(isStale(Date.now() - 10 * 60_000), false);
  assert.equal(isStale(Date.now() - 4 * 3600_000), true);
}
console.log('combined: vsi testi uspešni');
