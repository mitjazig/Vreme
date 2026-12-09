// Testi namakalne potrebe (ETc = Kc·ET0). Zagon: node tests/agro-irrigation.test.mjs
import assert from 'node:assert/strict';
import { CROPS, CROPS_NO_SOURCE, STAGES } from '../js/agro-crops.js';
import { kcFor, cropNeed, cropById } from '../js/agro-irrigation.js';
import { addDays } from '../js/agro-water.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const T = '2026-07-15';
const mkDays = (et0s, ps, start) => et0s.map((e, i) => ({ key: addDays(start, i), et0: e, p: ps[i], pSrc: 'station', future: addDays(start, i) > T }));

// Kc: faza izbrana → ena vrednost; ni izbrana → razpon vseh faz
assert.deepEqual(kcFor(cropById('tomato'), 'mid'), { lo: 1.15, hi: 1.15, known: true });
const r = kcFor(cropById('tomato'), null); near(r.lo, 0.6); near(r.hi, 1.15); assert.equal(r.known, false);
const olive = kcFor(cropById('olive'), null); near(olive.lo, 0.65); near(olive.hi, 0.7);
assert.equal(kcFor(null, 'mid'), null);

// šifrant: vsaka kultura ima ini/mid/end v razumnem območju; smokve ni
for (const c of CROPS) for (const s of STAGES) { const v = c.kc[s.id]; assert.ok(v >= 0.2 && v <= 1.3, `${c.id} ${s.id} ${v}`); }
assert.equal(cropById('fig'), null); assert.equal(CROPS_NO_SOURCE[0].id, 'fig');

// ročni izračun: 7 dni nazaj do 14. 7.: ET0 [4,5,6,5,4,6,5] = 35, P [0,0,10,0,0,0,0] = 10; Kc mid paradižnika 1,15
const days = [
  ...mkDays([3, 3, 3, 3, 3, 3, 3], [0, 0, 0, 0, 0, 0, 0], addDays(T, -14)),
  ...mkDays([4, 5, 6, 5, 4, 6, 5], [0, 0, 10, 0, 0, 0, 0], addDays(T, -7)),
  ...mkDays([5, 5, 5, 5, 5, 5, 5, 5], [1, 0, 0, 0, 2, 0, 0, 0], T).slice(1),
];
const n = cropNeed(days, T, 'tomato', 'mid');
assert.equal(n.status, 'ok'); assert.equal(n.past7.have, 7);
near(n.past7.et0, 35); near(n.past7.p, 10); near(n.past7.etc.lo, 35 * 1.15); near(n.past7.d.lo, 35 * 1.15 - 10); assert.equal(n.past7.d.lo, n.past7.d.hi);
// napoved 7 dni: dnevi 16.–22. 7. (7 vrednosti); ET0 5 ×7 = 35, P = 0+0+0+2+0+0+0 → 2 (prva vrednost 1 odrezana s slice(1))
near(n.next7.et0, 35); near(n.next7.etc.lo, 35 * 1.15);
// brez faze: razpon
const nr = cropNeed(days, T, 'tomato', null); assert.ok(nr.past7.etc.lo < nr.past7.etc.hi); near(nr.past7.etc.lo, 35 * 0.6); near(nr.past7.etc.hi, 35 * 1.15); assert.equal(nr.kc.known, false);
// negativna razlika (veliko dežja): D < 0
const wet = days.map((d) => (d.key >= addDays(T, -7) && d.key < T ? { ...d, p: 40 } : d));
assert.ok(cropNeed(wet, T, 'lettuce', 'mid').past7.d.lo < 0);
// premalo podatkov: manjkajo padavine → status nodata, ne »majhna potreba«
const holes = days.map((d, i) => (d.key >= addDays(T, -7) && d.key < T && i % 2 ? { ...d, p: null } : d));
assert.equal(cropNeed(holes, T, 'tomato', 'mid').status, 'nodata');
assert.equal(cropNeed([], T, 'tomato', 'mid').status, 'nodata');
// kultura brez vira
assert.equal(cropNeed(days, T, 'fig', 'mid').status, 'nosource');
// viri padavin se prenesejo
assert.deepEqual(n.past7.pSources, ['station']);
console.log('agro-irrigation: vsi testi uspešni');
