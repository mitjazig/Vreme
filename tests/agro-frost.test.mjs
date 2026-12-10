// Testi pregleda noči (pozeba). Zagon: node tests/agro-frost.test.mjs
import assert from 'node:assert/strict';
import { frostNights, nightKeys, groundEstimate, coolingType, frostAlertSeason, NIGHT } from '../js/agro-frost.js';
import { zonedMs } from '../js/alerts-engine.js';
import { T } from '../js/alerts-config.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const HOUR = 3600_000;
const series = (startKey, hours) => { const t0 = zonedMs(startKey, 0); return Array.from({ length: hours }, (_, i) => t0 + i * HOUR); };
const flat = (n, v) => Array(n).fill(v);
const model = (n, o) => ({ temp: flat(n, o.temp), dew: flat(n, o.dew ?? -5), cloud: flat(n, o.cloud), wind: flat(n, o.wind) });

// ocena pri tleh enaka pravilu opozoril
near(groundEstimate(1, 10, 5), 1 - T.frostClearCalmOffsetC); near(groundEstimate(1, 90, 5), 1 - T.frostOtherOffsetC);
near(groundEstimate(1, 10, 30), 1 - T.frostOtherOffsetC); assert.equal(groundEstimate(1, null, 5), null);

// tip ohlajanja
assert.equal(coolingType(-1, 10, 5), 'radiative');
assert.equal(coolingType(-4, 80, 35), 'advective');
assert.equal(coolingType(3, 80, 35), 'unclear');   // vetrovno, a nad lediščem
assert.equal(coolingType(-2, 90, 5), 'unclear');   // oblačno in mirno
assert.equal(coolingType(-2, null, 5), 'unclear');

// noči: zvečer vs. zgodaj zjutraj
assert.deepEqual(nightKeys(zonedMs('2026-04-10', 14)), ['2026-04-10', '2026-04-11', '2026-04-12']);
assert.equal(nightKeys(zonedMs('2026-04-10', 5))[0], '2026-04-09');
assert.equal(nightKeys(zonedMs('2026-12-31', 20))[1], '2027-01-01');

const now = zonedMs('2026-04-10', 12);
const times = series('2026-04-09', 24 * 6);
const n = times.length;

// jasna mirna noč z minimumom ob 5. uri
{
  const a = model(n, { temp: 8, cloud: 5, wind: 3 });
  const i5 = times.indexOf(zonedMs('2026-04-11', 5));
  a.temp[i5] = -1; a.temp[i5 - 1] = -0.5; a.temp[i5 + 1] = 0.5; a.dew[i5] = -3;
  const [first, second] = frostNights({ times, models: { A: a } }, now);
  assert.equal(first.status, 'ok'); near(first.tmin, -1); assert.equal(first.at, times[i5]); assert.equal(first.hoursBelow0, 2);
  near(first.ground, -1 - T.frostClearCalmOffsetC); assert.equal(first.type, 'radiative'); assert.equal(first.dew, -3);
  assert.equal(first.below0, 1); assert.equal(first.models, 1);
  near(second.tmin, 8); assert.equal(second.below0, 0);
}
// trije modeli: mediana, razpon, ujemanje
{
  const m = { A: model(n, { temp: -2, cloud: 80, wind: 30 }), B: model(n, { temp: -1, cloud: 80, wind: 30 }), C: model(n, { temp: 2, cloud: 80, wind: 30 }) };
  const [x] = frostNights({ times, models: m }, now);
  near(x.tmin, -1); near(x.tminLo, -2); near(x.tminHi, 2); assert.equal(x.below0, 2); assert.equal(x.models, 3); assert.equal(x.type, 'advective');
}
// model brez podatkov se ne šteje; brez oblačnosti ni ocene pri tleh
{
  const empty = { temp: flat(n, null), dew: flat(n, null), cloud: flat(n, null), wind: flat(n, null) };
  const noCloud = model(n, { temp: -1, cloud: null, wind: 3 });
  const [x] = frostNights({ times, models: { A: empty, B: noCloud } }, now);
  assert.equal(x.models, 1); assert.equal(x.ground, null); assert.equal(x.type, 'unclear'); assert.equal(x.groundModels, 0);
}
// brez podatkov → nodata (ne »ni pozebe«)
assert.equal(frostNights({ times: [], models: {} }, now)[0].status, 'nodata');
assert.equal(frostNights(null, now)[0].status, 'nodata');
// prekratka vrsta za tretjo noč → nodata
{
  const t = series('2026-04-09', 24 * 3);
  const r = frostNights({ times: t, models: { A: model(t.length, { temp: 5, cloud: 5, wind: 3 }) } }, now);
  assert.equal(r[0].status, 'ok'); assert.equal(r[2].status, 'nodata');
}
// premik ure (zadnja nedelja v marcu in oktobru): okno ima 15 oz. 17 ur in ni napake
for (const [key, hours] of [['2026-03-28', 15], ['2026-10-24', 17]]) {
  const t = series(key, 24 * 5);
  const [x] = frostNights({ times: t, models: { A: model(t.length, { temp: -1, cloud: 5, wind: 3 }) } }, zonedMs(key, 12));
  assert.equal(x.status, 'ok'); assert.equal((x.to - x.from) / HOUR + 1, hours); assert.equal(x.hoursBelow0, hours);
}
// sezona opozoril
assert.equal(frostAlertSeason('2026-04-10'), true); assert.equal(frostAlertSeason('2026-12-10'), false);
assert.equal(NIGHT.fromHour, 18);
console.log('agro-frost: vsi testi uspešni');
