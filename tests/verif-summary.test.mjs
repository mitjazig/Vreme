// Testi povzetka in združevanja. Zagon: node tests/verif-summary.test.mjs
import assert from 'node:assert/strict';
import { summarize, explain, aggregate } from '../js/verif-summary.js';
import { rank } from '../js/verif-metrics.js';
import { periodRange } from '../js/verif-data.js';

const names = { a: 'ICON', b: 'GFS' };
const mk = (param, stats, extra = {}) => ({ param, stats, rank: rank(param, stats), count: 700, daily: false, ...extra });
const st = (mae, bias, rmse = mae) => ({ n: 700, mae, bias, rmse, coverage: 0.97 });

const temp = mk('temp', { a: st(1.2, -0.2), b: st(2.3, -2.2) });
const text = summarize({ temp }, names, 'V zadnjih 30 dneh', '24–48 h');
assert.match(text, /najnatančnejši ICON \(povprečna napaka 1,2 °C\)/);
assert.match(text, /GFS je temperaturo v povprečju podcenjeval za 2,2 °C/);
assert.doesNotMatch(text, /ICON je temperaturo/); // odstopanje pod pragom
assert.match(explain(temp, names), /ICON je prvi/);

// izenačeno in premalo podatkov: brez razglasitve
const tie = mk('temp', { a: st(1.20, 0), b: st(1.22, 0) });
assert.match(summarize({ temp: tie }, names, 'V', 'x'), /izenačena/);
const few = mk('temp', { a: { ...st(1, 0), n: 5 }, b: { ...st(2, 0), n: 5 } });
assert.match(summarize({ temp: few }, names, 'V', 'x'), /ni dovolj podatkov/);
assert.match(explain(few, names), /ne razglašamo/);

// dnevno povprečje in napaka
const r = { param: 'temp', pairs: { a: [{ t: Date.parse('2026-06-10T08:00Z'), obs: 10, fc: 12 }, { t: Date.parse('2026-06-10T09:00Z'), obs: 20, fc: 18 }, { t: '2026-06-11', obs: 5, fc: 6 }] } };
const g = aggregate(r, 'day');
assert.deepEqual(g.keys, ['2026-06-10', '2026-06-11']);
assert.deepEqual(g.obs, [15, 5]); assert.deepEqual(g.err.a, [0, 1]);
assert.deepEqual(aggregate({ param: 'temp', pairs: { a: r.pairs.a.slice(0, 2) } }, 'hourOfDay').keys, [10, 11]);
// smer: povprečje absolutne kotne napake
assert.deepEqual(aggregate({ param: 'dir', pairs: { a: [{ t: '2026-06-10', obs: 359, fc: 9 }, { t: '2026-06-10', obs: 9, fc: 359 }] } }, 'day').err.a, [10]);

// obdobje: celi lokalni dnevi do včeraj
const p = periodRange(7, Date.parse('2026-12-11T10:00Z'));
assert.equal(p.first, '2026-12-04'); assert.equal(p.last, '2026-12-10'); assert.equal((p.end - p.start) / 3600_000, 168);
assert.equal(periodRange(null).first, '2024-03-01');
console.log('verif-summary: vsi testi uspešni');
