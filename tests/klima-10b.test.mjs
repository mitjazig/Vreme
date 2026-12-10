// Testi indeksov ETCCDI in rekordov (10B). Zagon: node tests/klima-10b.test.mjs
import assert from 'node:assert/strict';
import * as I from '../js/klima-indices.js';
import * as R from '../js/klima-records.js';
import { addDays } from '../js/agro-water.js';

const near = (a, b, e = 1e-9) => assert.ok(a != null && Math.abs(a - b) < e, `${a} ≠ ${b}`);
const gen = (from, to, f) => { const m = new Map(); for (let k = from; k <= to; k = addDays(k, 1)) m.set(k, { key: k, ...f(k) }); return m; };
const flat = { tmean: 10, tmax: 15, tmin: 5, p: 0 };

// kvantil tip 8 (primerjava z ročnim izračunom): n=5, p=0,5 → mediana
near(I.quantile([1, 2, 3, 4, 5], 0.5), 3);
near(I.quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9), 9 + ((10 + 1 / 3) * 0.9 + 1 / 3 - 9));
assert.equal(I.quantile([], 0.5), null); assert.equal(I.quantile([7], 0.9), 7);

// leto z znanimi dogodki
const map = gen('2001-01-01', '2001-12-31', () => ({ ...flat }));
const set = (k, o) => map.set(k, { ...map.get(k), ...o });
set('2001-01-10', { tmax: -1, tmin: -8, tmean: -4 });
set('2001-01-11', { tmin: 0 });                    // točno 0 ni hladen dan
set('2001-07-01', { tmax: 25, tmin: 20 });         // točno 25/20: ni SU in ni TR, je pa tropska noč po ARSO
set('2001-07-02', { tmax: 36, tmin: 21 });
set('2001-07-03', { tmax: 30, tmin: 19 });
for (const [i, p] of [12, 25, 1, 0.9, 40].entries()) set(addDays('2001-09-01', i), { p });
{
  const r = I.yearIndices(map, 2001);
  assert.equal(r.FD, 1); assert.equal(r.ID, 1); assert.equal(r.SU, 2); assert.equal(r.TR, 1); assert.equal(r.TROP, 2);
  assert.equal(r.HOT30, 2); assert.equal(r.HOT35, 1); assert.equal(r.TXx, 36); assert.equal(r.TNn, -8);
  near(r.PRCPTOT, 78); near(r.SDII, 78 / 4); assert.equal(r.R10mm, 3); assert.equal(r.R20mm, 2);
  near(r.Rx1day, 40); near(r.Rx5day, 78.9); assert.equal(r.CWD, 3); assert.equal(r.CDD, 243); // 1. 1.–31. 8.
  assert.equal(r.TX90p, null); // brez pragov
}
// nepopolno leto → null
{ const m = new Map(map); m.delete('2001-05-05'); assert.equal(I.yearIndices(m, 2001), null); }
{ const m = new Map(map); m.set('2001-05-05', { ...m.get('2001-05-05'), p: null }); assert.equal(I.yearIndices(m, 2001), null); }
// prestopno leto
assert.equal(I.fullYear(gen('2004-01-01', '2004-12-31', () => flat), 2004).length, 366);

// nizi
const seq = [1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1].map((x) => ({ x }));
assert.equal(I.daysInSpells(seq, (d) => d.x, 6), 7); assert.equal(I.longestRun(seq, (d) => d.x), 7);
assert.equal(I.daysInSpells(seq, (d) => d.x, 5), 12);

// rastna sezona: TG 0 do 31. 3., 10 do 31. 10., nato 0 → 1. 4.–31. 10. = 214 dni
{
  const g = [...gen('2001-01-01', '2001-12-31', (k) => ({ tmean: k >= '2001-04-01' && k <= '2001-10-31' ? 10 : 0 })).values()];
  assert.equal(I.growingSeason(g), 214);
}

// percentili: baza s konstantnimi vrednostmi, nato leto z izrazito toplejšimi dnevi
{
  const m = gen('1960-12-01', '1992-12-31', (k) => ({ ...flat, ...(k >= '1991-07-01' && k <= '1991-07-10' ? { tmax: 20, tmin: 9 } : {}) }));
  const th = I.percentileThresholds(m);
  near(th.tx90.get('07-05'), 15); near(th.tn10.get('01-01'), 5);
  const r = I.yearIndices(m, 1991, th);
  near(r.TX90p, 10 / 365 * 100); near(r.TN90p, 10 / 365 * 100); near(r.TX10p, 0); assert.equal(r.WSDI, 10); assert.equal(r.CSDI, 0);
  assert.equal(I.yearIndices(m, 1990, th).TX90p, null); // leto v bazi: brez bootstrapa ne prikažemo
  assert.equal(I.percentileThresholds(gen('1980-01-01', '1990-12-31', () => flat)), null);
  const s = I.indexSeries(m, 1991, 1992, th);
  assert.equal(s.length, 2); near(I.periodMean(s, 'WSDI', [1991, 1992]), 5); assert.equal(I.periodMean(s, 'WSDI', [1991, 2020]), null);
}

// rekordi z izenačitvijo
{
  const e = R.extreme([{ key: 'a', v: 5 }, { key: 'b', v: 7.001 }, { key: 'c', v: 7 }, { key: 'd', v: null }], 'v');
  assert.deepEqual(e, { value: 7, keys: ['b', 'c'] });
  assert.deepEqual(R.extreme([{ key: 'a', v: -2 }, { key: 'b', v: 3 }], 'v', 'min'), { value: -2, keys: ['a'] });
  assert.equal(R.extreme([], 'v'), null);
}
// mesečni in letni agregati: nepopolno leto ne tekmuje
{
  const days = [...gen('2001-01-01', '2002-06-30', (k) => ({ tmean: k < '2002' ? 10 : 20, p: 1 })).values()];
  const a = R.aggregates(days);
  assert.equal(a.years.find((y) => y.key === '2001').tmean, 10); near(a.years.find((y) => y.key === '2001').p, 365);
  assert.equal(a.years.find((y) => y.key === '2002').tmean, null); assert.equal(a.years.find((y) => y.key === '2002').p, null);
  near(a.months.find((m) => m.key === '2002-02').p, 28);
  const holes = days.filter((d) => !(d.key >= '2001-03-01' && d.key <= '2001-03-05'));
  assert.equal(R.aggregates(holes).months.find((m) => m.key === '2001-03').p, null);
}
// sušni niz: manjkajoč dan prekine; izenačena niza
{
  const d = (k, p) => ({ key: k, p });
  const r = R.longestSpell([d('2001-01-01', 0), d('2001-01-02', 0), d('2001-01-03', 5), d('2001-01-04', 0), d('2001-01-05', 0), d('2001-01-07', 0)], (p) => p < 1);
  assert.equal(r.value, 2); assert.equal(r.spells.length, 2); assert.equal(r.spells[1].from, '2001-01-04');
}
// drsečih 24 ur čez polnoč (števec se ponastavi) ≠ dnevna vsota
{
  const t0 = Date.UTC(2026, 0, 1, 0);
  const rs = [];
  for (let h = 0; h < 72; h++) {
    const day = Math.floor(h / 24); const hh = h % 24;
    let total = 0;
    if (day === 0) total = hh >= 20 ? (hh - 19) * 10 : 0;   // 40 mm zvečer
    if (day === 1) total = Math.min(hh + 1, 4) * 10;        // 40 mm po polnoči
    rs.push({ time: new Date(t0 + h * 3600_000), precipTotal: total });
  }
  near(R.rolling24h(rs).value, 80);
  const days = R.stationDays(rs, (x) => x.toISOString().slice(0, 10));
  near(R.extreme(days, 'p').value, 40);
  assert.equal(R.rolling24h([]), null);
}
// dnevni povzetek: nepopoln dan nima dnevne najvišje, neverjetne vrednosti zavržene
{
  const rs = [{ time: new Date('2026-01-01T10:00:00Z'), temp: 12, windGust: 500, pressure: 200, precipTotal: -3 }];
  const [d] = R.stationDays(rs, () => '2026-01-01');
  assert.equal(d.tmax, null); assert.equal(d.absMax, 12); assert.equal(d.gust, null); assert.equal(d.pmin, null); assert.equal(d.p, null);
}
console.log('klima-10b: vsi testi uspešni');
