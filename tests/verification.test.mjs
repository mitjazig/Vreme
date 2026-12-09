// Zagon: node tests/verification.test.mjs
import assert from 'node:assert/strict';
import { bucketObservations, pairSeries, commonPairs, computeStats, rankModels, summarize, dailyAggregate } from '../js/verification.js';

const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const H = 3600_000;
const t0 = Date.UTC(2026, 0, 1, 0);

// computeStats – ročno izračunan primer: napake +1, −2, +1
const s = computeStats([{ obs: 10, fc: 11 }, { obs: 12, fc: 10 }, { obs: 14, fc: 15 }], 4, [1, 2]);
assert.equal(s.n, 3);
close(s.mae, 4 / 3);
close(s.rmse, Math.sqrt(2));
close(s.bias, 0);
assert.equal(s.maxAbs, 2);
close(s.within[0], 2 / 3);
close(s.within[1], 1);
close(s.coverage, 0.75);
assert.equal(computeStats([], 10).n, 0);

// bucketObservations – ±30 min v najbližjo uro, povprečje znotraj ure
const obs = bucketObservations([
  { time: new Date(t0 + 10 * 60e3), temp: 4 },      // → 00:00
  { time: new Date(t0 - 20 * 60e3), temp: 6 },      // → 00:00
  { time: new Date(t0 + 50 * 60e3), temp: 8 },      // → 01:00
  { time: new Date(t0 + 2 * H), temp: null },       // zavrženo
], (r) => r.temp);
close(obs.get(t0), 5);
close(obs.get(t0 + H), 8);
assert.equal(obs.has(t0 + 2 * H), false);

// pairSeries – manjkajoče vrednosti se izpustijo
const p = pairSeries(obs, { times: [t0, t0 + H, t0 + 2 * H], values: [6, null, 9] });
assert.equal(p.length, 1);

// commonPairs – presek ur; model brez podatkov se izloči
const a = [{ t: 1, obs: 1, fc: 1 }, { t: 2, obs: 1, fc: 1 }, { t: 3, obs: 1, fc: 1 }];
const b = [{ t: 2, obs: 1, fc: 2 }, { t: 3, obs: 1, fc: 2 }];
const c = commonPairs({ A: a, B: b, C: [] });
assert.equal(c.hours, 2);
assert.deepEqual(c.excluded, ['C']);
assert.equal(c.common.A.length, 2);

// rankModels – premalo primerjav → brez »najboljšega«
const few = rankModels({ A: computeStats(a, 3), B: computeStats(b, 3) });
assert.equal(few.best, null);
assert.equal(few.enough, false);
// dovolj primerjav
const many = (e) => Array.from({ length: 30 }, (_, i) => ({ t: i, obs: 10, fc: 10 + e }));
const ok = rankModels({ A: computeStats(many(1), 30), B: computeStats(many(2), 30) });
assert.equal(ok.best, 'A');
const tie = rankModels({ A: computeStats(many(1), 30), B: computeStats(many(1), 30) });
assert.equal(tie.best, null);
assert.equal(tie.tie, true);
// pokritost pod pragom
assert.equal(rankModels({ A: computeStats(many(1), 100), B: computeStats(many(2), 100) }).best, null);

// summarize – ne razglasi zmagovalca, če ni dovolj podatkov
assert.match(summarize({ rank: few, names: { A: 'A', B: 'B' }, horizonH: 24, days: 7, unit: '°C' }), /premalo/);
assert.match(summarize({ rank: ok, names: { A: 'A', B: 'B' }, horizonH: 24, days: 30, unit: '°C' }), /najnatančnejši A/);

// dailyAggregate
const d = dailyAggregate({ A: [{ t: t0 + 12 * H, obs: 10, fc: 12 }] });
assert.equal(d.length, 1);
close(d[0].err.A, 2);

console.log('verification: vsi testi uspešni');
