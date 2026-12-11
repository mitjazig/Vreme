// Testi modula za vinsko trto (9C-2). Zagon: node tests/agro-vine.test.mjs
import assert from 'node:assert/strict';
import * as V from '../js/agro-vine.js';
import { zonedMs } from '../js/alerts-engine.js';
import { addDays } from '../js/agro-water.js';

const H = 3600_000;
const days = [];
for (let k = '2026-01-01'; k <= '2026-12-31'; k = addDays(k, 1)) days.push({ key: k, tmax: 26, tmin: 14, tmean: 19 });

// Winkler: 214 dni (apr–okt) × (20 − 10) = 2140 → razred IV
const w = V.winkler(days, '2026-12-11');
assert.equal(w.status, 'done'); assert.equal(w.total, 2140); assert.equal(w.region, 'IV');
assert.equal(V.winklerRegion(1389), 'I'); assert.equal(V.winklerRegion(1390), 'II'); assert.equal(V.winklerRegion(2300), 'V');
// med sezono ni razreda; pred aprilom ni vsote
const run = V.winkler(days, '2026-06-01');
assert.equal(run.status, 'running'); assert.equal(run.total, 610); assert.equal(run.region, null);
assert.equal(V.winkler(days, '2026-03-15').status, 'before');
// manjkajoči dnevi: brez razreda
const holes = V.winkler(days.filter((d) => !d.key.startsWith('2026-07')), '2026-12-11');
assert.equal(holes.complete, false); assert.equal(holes.region, null);
// Huglin: 183 dni × ((9 + 16) / 2 = 12,5) × 1,04
assert.ok(Math.abs(V.huglin(days, '2026-12-11').total - 183 * 12.5 * 1.04) < 1e-6);

const start = zonedMs('2026-05-01');
const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ t: start + i * H, temp: 15, rh: 60, precip: 0, ...f(i) }));
// peronospora: 10 mm v 48 h pri ≥ 10 °C
assert.deepEqual(V.downyDays(mk(48, (i) => (i < 10 ? { precip: 1 } : {}))), ['2026-05-02']);
assert.deepEqual(V.downyDays(mk(48, (i) => (i < 9 ? { precip: 1 } : {}))), []);
assert.deepEqual(V.downyDays(mk(48, (i) => (i < 10 ? { precip: 1, temp: i === 0 ? 9.9 : 15 } : {}))), []);
// oidij: 6 zaporednih ur 21–30 °C; 5 ur ali prekinitev ne šteje
const warm = mk(72, (i) => {
  const d = Math.floor(i / 24); const h = i % 24;
  if (d === 0 && h >= 10 && h < 16) return { temp: 25 };
  if (d === 1 && h >= 10 && h < 15) return { temp: 25 };
  if (d === 2 && h >= 10 && h < 17 && h !== 13) return { temp: 25 };
  return {};
});
assert.deepEqual(V.powderyDays(warm, '2026-05-01', '2026-05-03'), { count: 1, have: 3 });
// botritis: samo 15–20 °C in mokro
const b = V.botrytisHours(mk(24, (i) => (i < 5 ? { rh: 95 } : i === 8 ? { precip: 1 } : i === 10 ? { rh: 95, temp: 25 } : {})), '2026-05-01', '2026-05-01');
assert.deepEqual(b, { total: 6, longest: 5, have: 24 });
assert.equal(V.inSeason('2026-12-11'), false); assert.equal(V.inSeason('2026-04-01'), true);
console.log('agro-vine: vsi testi uspešni');
