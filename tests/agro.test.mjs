// Testi agrometeorologije 9A. Zagon: node tests/agro.test.mjs
import assert from 'node:assert/strict';
import { stationDailyRain, rainLastHours, mergeDaily, sumPeriod, waterBalance, cumulativeBalance, monthlyBalance, dryStreak, forecastRain, addDays, daysBetween } from '../js/agro-water.js';
import { gddDay, gddSeries, seasonStats } from '../js/agro-gdd.js';
import { zonedMs } from '../js/alerts-engine.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const T = '2026-06-10';
const mk = (key, o) => ({ key, ...o });

// 1) koledarska aritmetika
assert.equal(addDays('2026-03-01', -1), '2026-02-28'); assert.equal(addDays('2027-03-01', -1), '2027-02-28');
assert.equal(addDays('2028-03-01', -1), '2028-02-29'); assert.equal(daysBetween('2026-01-01', '2026-12-31'), 364);
assert.equal(addDays('2026-10-25', 1), '2026-10-26'); // prehod DST ne vpliva

// 2) dnevne padavine postaje (max števca); popoln dan ≥ 18 zapisov
{
  const rs = [];
  for (let h = 0; h < 24; h++) rs.push({ time: new Date(zonedMs('2026-06-01', h) + 30 * 60_000), precipTotal: h < 10 ? 0 : 5 });
  for (let h = 0; h < 6; h++) rs.push({ time: new Date(zonedMs('2026-06-02', h)), precipTotal: 1.2 });
  rs.push({ time: new Date(zonedMs('2026-06-03', 5)), precipTotal: null });
  const m = stationDailyRain(rs);
  assert.equal(m.get('2026-06-01').mm, 5); assert.equal(m.get('2026-06-01').complete, true);
  assert.equal(m.get('2026-06-02').complete, false); assert.equal(m.has('2026-06-03'), false);
}
// 3) padavine v 24 h iz števca vključno s ponastavitvijo ob polnoči
{
  const now = zonedMs('2026-06-02', 12);
  const rs = [];
  const val = { '2026-06-01': (h) => (h < 18 ? 0 : 4), '2026-06-02': (h) => (h < 3 ? 1 : 1) };
  for (let h = 0; h < 24; h++) rs.push({ time: new Date(zonedMs('2026-06-01', h)), precipTotal: val['2026-06-01'](h) });
  for (let h = 0; h <= 12; h++) rs.push({ time: new Date(zonedMs('2026-06-02', h)), precipTotal: 1 });
  const r = rainLastHours(rs, now, 24);
  near(r.mm, 4 + 1, 1e-9); // 4 mm (1. 6. zvečer) + 1 mm (2. 6. po polnoči, ponastavitev)
  assert.equal(r.enough, true);
  assert.equal(rainLastHours([], now, 24).enough, false);
}
// 4) združevanje virov: postaja > reanaliza > napoved; ET₀ reanaliza > napoved
{
  const era = [mk('2026-06-08', { p: 10, et0: 4, tmax: 25, tmin: 12, tmean: 18 }), mk('2026-06-09', { p: 0, et0: 5, tmax: 27, tmin: 13, tmean: 20 })];
  const fc = [mk('2026-06-09', { p: 2, et0: 9 }), mk('2026-06-10', { p: 1, et0: 4.5, tmax: 26, tmin: 14, tmean: 20 }), mk('2026-06-11', { p: 0, et0: 5, tmax: 28, tmin: 15, tmean: 21 })];
  const station = new Map([['2026-06-08', { mm: 14, n: 24, complete: true }], ['2026-06-09', { mm: 3, n: 5, complete: false }]]);
  const d = mergeDaily({ era, forecast: fc, station }, T);
  const by = Object.fromEntries(d.map((x) => [x.key, x]));
  assert.equal(by['2026-06-08'].p, 14); assert.equal(by['2026-06-08'].pSrc, 'station');
  assert.equal(by['2026-06-09'].p, 0); assert.equal(by['2026-06-09'].pSrc, 'reanalysis'); assert.equal(by['2026-06-09'].et0, 5);
  assert.equal(by['2026-06-10'].pSrc, 'model'); assert.equal(by['2026-06-11'].future, true);
}
// 5) bilanca: ročno izračunano. 5 dni: P = [10,0,0,20,0], ET0 = [4,5,5,3,6] → P=30, ET0=23, bilanca=+7
{
  const P = [10, 0, 0, 20, 0]; const E = [4, 5, 5, 3, 6];
  const days = P.map((p, i) => ({ key: addDays('2026-06-01', i), p, pSrc: 'station', et0: E[i], et0Src: 'reanalysis', future: false }));
  const wb = waterBalance(days, '2026-06-05', 5);
  near(wb.p, 30); near(wb.et0, 23); near(wb.balance, 7); assert.equal(wb.enough, true); assert.equal(wb.pFromStation, true);
  const cum = cumulativeBalance(days, '2026-06-01', '2026-06-05').map((x) => x.value);
  assert.deepEqual(cum, [6, 1, -4, 13, 7]);
  const sp = sumPeriod(days, '2026-06-05', 3, 'p'); near(sp.value, 20);
  // 10-dnevno obdobje s samo 5 dnevi podatkov: premalo pokritosti
  const wb10 = waterBalance(days, '2026-06-05', 10); assert.equal(wb10.enough, false); near(wb10.coverage, 0.5);
}
// 6) negativna bilanca (suša)
{
  const days = Array.from({ length: 30 }, (_, i) => ({ key: addDays('2026-07-01', i), p: 0, pSrc: 'station', et0: 5, et0Src: 'reanalysis', future: false }));
  const wb = waterBalance(days, '2026-07-30', 30); near(wb.balance, -150);
}
// 7) sušno obdobje: dnevi < 1 mm; manjkajoč podatek prekine (ne predpostavlja suhega)
{
  const p = [5, 0.5, 0, 0.9, 0, 0]; // 6 dni; zadnjih 5 je suhih
  const days = p.map((v, i) => ({ key: addDays('2026-06-01', i), p: v }));
  const ds = dryStreak(days, '2026-06-06', 10); assert.equal(ds.current, 5); assert.equal(ds.longest, 5);
  const gap = days.filter((d) => d.key !== '2026-06-04');
  const ds2 = dryStreak(gap, '2026-06-06', 10); assert.equal(ds2.current, 2); assert.equal(ds2.endedByMissing, true);
  const wet = dryStreak([{ key: '2026-06-06', p: 12 }], '2026-06-06', 10); assert.equal(wet.current, 0);
}
// 8) mesečne bilance in napoved padavin
{
  const days = [mk('2026-05-30', { p: 2, et0: 3, future: false }), mk('2026-05-31', { p: 0, et0: 4, future: false }), mk('2026-06-01', { p: 10, et0: 2, future: false }), mk('2026-06-11', { p: 3, future: true }), mk('2026-06-12', { p: 4, future: true })];
  const mb = monthlyBalance(days, '2026-06-10');
  near(mb[0].balance, -5); near(mb[1].balance, 8); assert.equal(mb[1].partial, true);
  near(forecastRain(days, '2026-06-10', 3).value, 3 + 4);
}
// 9) GDD: ročno. Tmax 20, Tmin 10 → 15 − 10 = 5; hladen dan → 0 (ne negativno); manjkajoče → null
{
  near(gddDay(20, 10, 10), 5); near(gddDay(8, 2, 10), 0); assert.equal(gddDay(null, 3, 10), null);
  near(gddDay(30, 20, 5), 20);
  const days = [mk('2026-04-01', { tmax: 20, tmin: 10 }), mk('2026-04-02', { tmax: 8, tmin: 2 }), mk('2026-04-03', { tmax: 26, tmin: 14 }), mk('2026-04-04', { tmax: null, tmin: 5 }), mk('2026-04-05', { tmax: 30, tmin: 20, future: true })];
  const g = gddSeries(days, 10, '2026-04-01', '2026-04-05');
  near(g.total, 5 + 0 + 10); assert.equal(g.missing, 1); assert.equal(g.days, 4);
  assert.deepEqual(g.series.map((s) => s.cumulative), [5, 5, 15, 15]);
}
// 10) dnevi s pozebo in vroči dnevi, ekstremi
{
  const days = [mk('2026-03-01', { tmax: 8, tmin: -3 }), mk('2026-03-02', { tmax: 10, tmin: 0 }), mk('2026-07-01', { tmax: 31.5, tmin: 20 }), mk('2026-07-02', { tmax: 30, tmin: 19 }), mk('2026-07-03', { tmax: 29.9, tmin: 18 })];
  const s = seasonStats(days, '2026-01-01', '2026-12-31');
  assert.equal(s.frostDays, 1); assert.equal(s.hotDays, 2); assert.equal(s.minT.value, -3); assert.equal(s.maxT.key, '2026-07-01'); assert.equal(s.lastFrost, '2026-03-01');
}
console.log('agro: vsi testi uspešni');
