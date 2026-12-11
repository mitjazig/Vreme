// Testi verifikacijskih metrik z ročno izračunanimi rezultati. Zagon: node tests/verif-metrics.test.mjs
import assert from 'node:assert/strict';
import * as V from '../js/verif-metrics.js';
import { computeStats } from '../js/verification.js';
import { zonedMs } from '../js/alerts-engine.js';

const H = 3600_000;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} ≠ ${b}`);

// MAE/RMSE/bias: napake +1, −1, +3 → MAE 5/3, RMSE √(11/3), bias +1, maks 3
{
  const s = computeStats([{ obs: 10, fc: 11 }, { obs: 10, fc: 9 }, { obs: 10, fc: 13 }], 6, [1, 2]);
  near(s.mae, 5 / 3); near(s.rmse, Math.sqrt(11 / 3)); near(s.bias, 1); near(s.maxAbs, 3); near(s.within[0], 2 / 3); near(s.coverage, 0.5);
}

// kotne razlike čez 0°
assert.equal(V.angleDiff(1, 359), 2); assert.equal(V.angleDiff(359, 1), -2);
assert.equal(V.angleDiff(180, 0), 180); assert.equal(V.angleDiff(90, 90), 0);
{
  const s = V.directionStats([{ obs: 359, fc: 9 }, { obs: 1, fc: 11 }], 2, [45]);
  near(s.mae, 10); near(s.bias, 10); near(s.within[0], 1);
  // nasprotni napaki ±90°: MAE 90, srednji odklon 0; napake enakomerno po krogu: odklon ni opredeljen
  near(V.directionStats([{ obs: 0, fc: 90 }, { obs: 0, fc: 270 }], 2, [45]).mae, 90);
  assert.equal(V.directionStats([0, 90, 180, 270].map((fc) => ({ obs: 0, fc })), 4, [45]).bias, null);
}

// POD/FAR/CSI: 3 zadetki, 1 zgrešen, 2 lažna alarma, 4 pravilni negativni
{
  const mk = (n, obs, fc) => Array.from({ length: n }, () => ({ obs, fc }));
  const s = V.eventStats([...mk(3, 5, 5), ...mk(1, 5, 0), ...mk(2, 0, 5), ...mk(4, 0, 0.9)], 10, 1);
  assert.deepEqual([s.hits, s.misses, s.falseAlarms, s.correctNegatives], [3, 1, 2, 4]);
  near(s.pod, 0.75); near(s.far, 0.4); near(s.csi, 0.5);
  // brez dogodkov so kazalniki nedoločeni, ne 0
  const dry = V.eventStats(mk(5, 0, 0), 5, 1);
  assert.deepEqual([dry.pod, dry.far, dry.csi], [null, null, null]);
}

// meritve: odčitek ob :58 spada v naslednjo uro; ob dveh velja bližji; manjkajoče ostane null
{
  const t = Date.parse('2026-06-10T10:00Z');
  const m = V.stationHourly([
    { time: new Date(t - 120_000), temp: 20, humidity: null, windSpeed: 0 },
    { time: new Date(t + 20 * 60_000), temp: 25, humidity: 50 },
  ]);
  assert.equal(m.size, 1); assert.equal(m.get(t).temp, 20); assert.equal(m.get(t).rh, null); assert.equal(m.get(t).wind, 0);
}

// dnevne padavine: največji dnevni seštevek; dan brez poznega odčitka ali z luknjami ne velja
const dayReadings = (key, n, total) => Array.from({ length: n }, (_, i) => ({ time: new Date(zonedMs(key) + i * H + 58 * 60_000), precipTotal: total(i) }));
{
  const r = V.stationDailyRain([
    ...dayReadings('2026-06-10', 24, (i) => (i < 5 ? 0 : 7.5)),
    ...dayReadings('2026-06-11', 20, () => 3), // konča se ob 19:58
    ...dayReadings('2026-06-12', 24, () => 0).filter((_, i) => i > 10), // premalo ur
  ]);
  assert.deepEqual([...r], [['2026-06-10', 7.5]]);
}

// Previous Runs: pripona po horizontu
{
  const hourly = { time: ['2026-06-10T00:00'], temperature_2m_a: [1], temperature_2m_previous_day1_a: [2], precipitation_previous_day1_a: [null] };
  assert.equal(V.previousRunsSeries(hourly, 'a', 'h24').get(Date.parse('2026-06-10T00:00Z')).temp, 1);
  assert.deepEqual(V.previousRunsSeries(hourly, 'a', 'h48').get(Date.parse('2026-06-10T00:00Z')), { temp: 2 });
}

// arhiv: horizont = veljavnost − pridobitev; novejši posnetek prevlada
{
  const snap = (fetchedAt, start, base) => ({ fetchedAt, start, hours: 48, models: { a: { temp: Array.from({ length: 48 }, (_, i) => base + i) } } });
  const snaps = [snap('2026-06-10T12:00Z', '2026-06-10T14:00Z', 100), snap('2026-06-10T00:00Z', '2026-06-10T02:00Z', 0)];
  const s = V.archiveSeries(snaps, 'a', 'h24');
  assert.equal(s.get(Date.parse('2026-06-10T02:00Z')).temp, 0);
  assert.equal(s.get(Date.parse('2026-06-10T14:00Z')).temp, 100); // oba pokrivata, velja novejši
  assert.equal(s.has(Date.parse('2026-06-11T13:00Z')), false); // 25 h po novejšem, 37 h po starejšem
  assert.equal(V.archiveSeries(snaps, 'a', 'h48').get(Date.parse('2026-06-11T13:00Z')).temp, 123);
}

// analiza na skupnem naboru + dnevni ekstremi
const start = zonedMs('2026-06-01');
const end = zonedMs('2026-06-21');
const obs = new Map();
const a = new Map();
const b = new Map();
for (let t = start; t < end; t += H) {
  const h = Math.round((t - start) / H) % 24;
  obs.set(t, { temp: h, wind: h < 12 ? 0.5 : 2, dir: 350 });
  a.set(t, { temp: h + 1, dir: 10, precip: 0 });
  if (h !== 3) b.set(t, { temp: h - 2, dir: 350, precip: 0.1 });
}
{
  const r = V.analyze({ param: 'temp', obs, obsRain: new Map(), series: { a, b }, start, end });
  assert.equal(r.count, 20 * 23); assert.equal(r.stats.a.n, r.stats.b.n);
  near(r.stats.a.mae, 1); near(r.stats.b.bias, -2); assert.equal(r.rank.best, 'a');
}
{
  const r = V.analyze({ param: 'tmax', obs, obsRain: new Map(), series: { a, b }, start, end });
  assert.equal(r.count, 20); near(r.stats.a.bias, 1); near(r.stats.b.bias, -2);
  // 3. ura manjka modelu b, zato je minimum obeh računan iz istih ur
  near(V.analyze({ param: 'tmin', obs, obsRain: new Map(), series: { a, b }, start, end }).stats.a.bias, 1);
}
{
  // smer: samo ure z vetrom ≥ 1 m/s
  const r = V.analyze({ param: 'dir', obs, obsRain: new Map(), series: { a, b }, start, end });
  assert.equal(r.count, 20 * 12); near(r.stats.a.mae, 20); near(r.stats.b.mae, 0); assert.equal(r.rank.reason, 'coverage');
}
{
  // padavine: dnevna vsota 24 × 0 oz. dnevi modela b niso popolni
  const obsRain = new Map(Array.from({ length: 20 }, (_, i) => [`2026-06-${String(i + 1).padStart(2, '0')}`, i < 12 ? 4 : 0]));
  const c = new Map([...a].map(([t, v]) => [t, { ...v, precip: 0.2 }]));
  c.set(end, { precip: 0.2 }); a.set(end, { precip: 0 });
  const r = V.analyze({ param: 'rain', obs, obsRain, series: { a, c }, start, end });
  assert.equal(r.count, 20); near(r.stats.c.mae, (12 * 0.8 + 8 * 4.8) / 20); near(r.stats.a.mae, 12 * 4 / 20);
  const e = V.analyze({ param: 'rainEvent', obs, obsRain, series: { a, c }, start, end });
  near(e.stats.c.pod, 1); near(e.stats.c.far, 8 / 20); near(e.stats.a.csi, 0); assert.equal(e.rank.best, 'c');
  assert.equal(V.analyze({ param: 'rain', obs, obsRain, series: { b }, start, end }).count, 0);
}
{
  // model brez parametra se izloči in ne zmanjša nabora; en sam model ni »najboljši«
  const r = V.analyze({ param: 'temp', obs, obsRain: new Map(), series: { a, empty: new Map() }, start, end });
  assert.deepEqual(r.excluded, ['empty']); assert.equal(r.rank.best, null); assert.equal(r.rank.reason, 'models');
}
console.log('verif-metrics: vsi testi uspešni');
