// Testi modula za oljko (9C-1). Zagon: node tests/agro-olive.test.mjs
import assert from 'node:assert/strict';
import * as O from '../js/agro-olive.js';
import { zonedMs } from '../js/alerts-engine.js';

assert.equal(O.frostState(-3, -2), 'below'); assert.equal(O.frostState(-2, -2), 'below');
assert.equal(O.frostState(0, -2), 'near'); assert.equal(O.frostState(0.1, -2), 'above'); assert.equal(O.frostState(null, -2), null);

// mediana čez modele, manjkajoče vrednosti
{
  const h = O.hourlyMedian({ times: [1, 2], models: { a: { temp: [10, null], precip: [0, 0], gust: [5, 5] }, b: { temp: [14, null], precip: [0, 1], gust: [15, 5] } } });
  assert.equal(h[0].temp, 12); assert.equal(h[0].gust, 10); assert.equal(h[1].temp, null); assert.equal(h[1].precip, 0.5);
}
const start = zonedMs('2026-06-10', 0);
const mk = (f) => Array.from({ length: 72 }, (_, i) => ({ t: start + i * 3600_000, temp: 20, precip: 0, gust: 10, ...f(i) }));
const [harvest, prune] = O.TASKS;
const now = zonedMs('2026-06-10', 0);
{
  const w = O.taskWindows(mk(() => ({})), now, prune);
  assert.equal(w.length, 3); assert.equal(w[0].hours, 11); assert.equal(w[0].from, zonedMs('2026-06-10', 7)); assert.equal(w[0].to, zonedMs('2026-06-10', 18));
}
// dež ob 6h: obiranje čaka 6 ur po dežju, obrezovanje ne
{
  const h = mk((i) => (i === 6 ? { precip: 2 } : {}));
  assert.equal(O.taskWindows(h, now, harvest)[0].from, zonedMs('2026-06-10', 13));
  assert.equal(O.taskWindows(h, now, prune)[0].from, zonedMs('2026-06-10', 7));
}
// ves dan burja → ni okna; brez podatkov → ni ocene
{
  assert.equal(O.taskWindows(mk(() => ({ gust: 60 })), now, prune)[0].status, 'none');
  assert.equal(O.taskWindows(mk(() => ({ gust: null })), now, prune)[0].status, 'nodata');
  assert.equal(O.taskWindows([], now, prune)[0].status, 'past');
}
// zvečer za danes ni več ur
assert.equal(O.taskWindows(mk(() => ({})), zonedMs('2026-06-10', 19), prune)[0].status, 'past');
// ure aktivnosti muhe
{
  const a = O.flyActiveHours(mk((i) => ({ temp: i % 24 >= 10 && i % 24 < 15 ? 25 : i % 24 === 15 ? 36 : 12 })), '2026-06-10', 4);
  assert.deepEqual(a.map((x) => x.hours), [5, 5, 5, null]);
}
assert.deepEqual(O.hotDays([{ key: '2026-07-01', tmax: 32 }, { key: '2026-07-02', tmax: 31.9 }, { key: '2026-07-03', tmax: null }], '2026-07-01', '2026-07-03'), { count: 1, have: 2 });
console.log('agro-olive: vsi testi uspešni');
