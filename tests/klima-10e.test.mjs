// Testi klimatologije vetra (10E). Zagon: node tests/klima-10e.test.mjs
import assert from 'node:assert/strict';
import * as W from '../js/klima-wind.js';

const near = (a, b, e = 1e-9) => assert.ok(a != null && Math.abs(a - b) < e, `${a} ≠ ${b}`);

assert.equal(W.sectorOf(0), 0); assert.equal(W.sectorOf(359), 0); assert.equal(W.sectorOf(11.3), 1);
assert.equal(W.sectorOf(45), 2); assert.equal(W.sectorOf(180), 8); assert.equal(W.sectorOf(348.7), 15); assert.equal(W.sectorOf(360), 0);

// povprečna smer 350° in 10° je 0°, ne 180°
{
  const r = W.windRose([{ windSpeed: 3, windDir: 350 }, { windSpeed: 3, windDir: 10 }]);
  assert.ok(r.meanDir < 1e-6 || r.meanDir > 359.999999); near(r.R, Math.cos(Math.PI / 18));
  assert.equal(r.prevailing, 'S'); near(r.calm, 0);
}
// brezvetrje, razredi hitrosti, neveljavne vrednosti
{
  const r = W.windRose([{ windSpeed: 0, windDir: 90 }, { windSpeed: 12, windDir: 45 }, { windSpeed: 1, windDir: 45 }, { windSpeed: null, windDir: 45 }, { windSpeed: 500, windDir: 1 }, { windSpeed: 3, windDir: null }]);
  assert.equal(r.n, 3); near(r.calm, 100 / 3); near(r.meanSpeed, 13 / 3);
  assert.deepEqual(r.sectors[2].parts.map(Math.round), [33, 0, 0, 33]);
}
// nasprotni smeri: ni prevladujoče
{
  const r = W.windRose([{ windSpeed: 3, windDir: 0 }, { windSpeed: 3, windDir: 180 }]);
  near(r.R, 0, 1e-9); assert.equal(r.meanDir, null);
}
assert.equal(W.windRose([]), null);
// dnevi z burjo/jugom
{
  const day = (date, n, f) => Array.from({ length: n }, (_, h) => ({ time: new Date(`${date}T${String(h).padStart(2, '0')}:00:00Z`), windGust: 2, windDir: 270, ...f(h) }));
  const rs = [
    ...day('2025-01-01', 24, (h) => (h === 5 ? { windGust: 12, windDir: 45 } : {})),
    ...day('2025-01-02', 24, (h) => (h === 5 ? { windGust: 10, windDir: 150 } : {})),
    ...day('2025-01-03', 24, (h) => (h === 5 ? { windGust: 20, windDir: 270 } : {})),
    ...day('2025-01-04', 10, () => ({ windGust: 25, windDir: 45 })), // premalo meritev
  ];
  const [y] = W.windDays(rs, (t) => t.toISOString().slice(0, 10));
  assert.deepEqual(y, { year: 2025, valid: 3, bora: 1, jugo: 1, maxGust: 20 });
}
console.log('klima-10e: vsi testi uspešni');
