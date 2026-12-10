// Testi valov, suše in »na ta dan« (10D). Zagon: node tests/klima-10d.test.mjs
import assert from 'node:assert/strict';
import * as E from '../js/klima-events.js';
import { addDays } from '../js/agro-water.js';

const gen = (from, to, f) => { const m = new Map(); for (let k = from; k <= to; k = addDays(k, 1)) m.set(k, { key: k, ...f(k) }); return m; };
const base = { tmean: 20, tmax: 25, tmin: 15, p: 5 };

const map = gen('2001-01-01', '2001-12-31', () => ({ ...base }));
const set = (from, n, o) => { for (let i = 0; i < n; i++) { const k = addDays(from, i); map.set(k, { ...map.get(k), ...o }); } };
set('2001-07-01', 3, { tmean: 26, tmax: 33 });
set('2001-07-10', 2, { tmean: 27 });      // prekratko
set('2001-07-20', 3, { tmean: 25 });      // točno na pragu ni »nad«
set('2001-12-29', 3, { tmean: 28, tmax: 35 });
{
  const w = E.heatWaves(map, 25, '2001-01-01', '2001-12-31');
  assert.equal(w.length, 2);
  assert.deepEqual([w[0].from, w[0].to, w[0].days, w[0].mean, w[0].peak, w[0].ongoing], ['2001-07-01', '2001-07-03', 3, 26, 33, false]);
  assert.equal(w[1].ongoing, true);
  const m = new Map(map); m.delete('2001-07-02'); // manjkajoč dan prekine val
  assert.equal(E.heatWaves(m, 25, '2001-01-01', '2001-12-31').length, 1);
  assert.deepEqual(E.perYear(w, 2000, 2001), [{ year: 2000, count: 0, days: 0 }, { year: 2001, count: 2, days: 6 }]);
}
// hladni val
{
  const tn10 = new Map(); for (let k = '2001-01-01'; k <= '2001-12-31'; k = addDays(k, 1)) tn10.set(k.slice(5), 0);
  set('2001-02-01', 4, { tmin: -5 });
  const c = E.coldWaves(map, tn10, '2001-01-01', '2001-12-31');
  assert.equal(c.length, 1); assert.equal(c[0].days, 4); assert.equal(c[0].peak, -5);
}
// suša: 20 dni da, 19 ne
set('2001-03-01', 20, { p: 0.9 });
set('2001-05-01', 19, { p: 0 });
{
  const d = E.drySpells(map, '2001-01-01', '2001-12-31');
  assert.equal(d.length, 1); assert.equal(d[0].days, 20); assert.ok(Math.abs(d[0].total - 18) < 1e-9);
}
// na ta dan: 29. februar samo v prestopnih letih, prihodnost izpuščena
{
  const m = gen('2000-01-01', '2009-12-31', (k) => ({ tmax: Number(k.slice(0, 4)) % 8 }));
  assert.deepEqual(E.sameDay(m, '02-29', '2009-12-31').map((d) => d.key.slice(0, 4)), ['2000', '2004', '2008']);
  const r = E.sameDay(m, '03-01', '2008-12-31');
  assert.equal(r.length, 9);
  assert.deepEqual(E.best(r, 'tmax'), { value: 7, years: ['2007'] });
  assert.deepEqual(E.best(r, 'tmax', 'min'), { value: 0, years: ['2000', '2008'] });
  assert.equal(E.best([], 'tmax'), null);
}
console.log('klima-10d: vsi testi uspešni');
