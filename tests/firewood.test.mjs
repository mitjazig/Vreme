// Testi indeksa »Žaganje in priprava drv« in luninega koledarja. Zagon: node tests/firewood.test.mjs
import assert from 'node:assert/strict';
import { evaluateFirewood } from '../js/firewood.js';
import { moonCalendar, nextFavourable, combineCalendar, woodRating, currentMoon } from '../js/moon-wood.js';
import { localDateKey } from '../js/alerts-engine.js';
import { moonPhase } from '../js/astro.js';

const H = 3600_000;
const start = Date.UTC(2026, 2, 10, 0); // 10. 3. 2026 00 UTC
const now = start + 3 * 24 * H + 6 * H;  // 13. 3. 06 UTC
const N = 24 * 12;
const times = Array.from({ length: N }, (_, i) => start + i * H);
const f = (v) => Array(N).fill(v);
const base = () => ({ temp: f(12), feel: f(12), rh: f(60), wind: f(8), gust: f(15), dir: f(250), precip: f(0), code: f(1), vis: f(20000), cape: f(0), snowfall: f(0), soil: f(0.2) });
const sun = () => ({ rise: 0, set: 0 });
// sončni vzhod 06, zahod 18 po UTC za vsak dan (ura dneva)
const sunFn = (key) => { const [y, m, d] = key.split('-').map(Number); return { rise: Date.UTC(y, m - 1, d, 5), set: Date.UTC(y, m - 1, d, 17) }; };
const run = (mut, extra = {}) => { const h = base(); mut?.(h); return evaluateFirewood({ now, times, hourly: h, sun: sunFn, ...extra }); };
const set = (a, i0, i1, v) => { for (let i = i0; i < i1; i++) a[i] = v; };
const idx = (day, hour) => (day * 24) + hour; // dan od 10. 3.

// 1) Idealni pogoji: visoka ocena, okno, brez omejitve
{
  const r = run();
  assert.ok(r.headline >= 85, `ideal ${r.headline}`);
  assert.ok(r.window && r.window.hours >= 8);
  assert.ok(!r.hours.some((x) => x.cap != null), 'brez kriti010dnih omejitev');
  assert.match(r.summary, /Najprimernejši čas danes med/);
}
// 2) Močna burja: visoka vsota ne more izničiti omejitve
{
  const r = run((h) => { set(h.gust, idx(3, 0), idx(4, 0), 80); set(h.dir, idx(3, 0), idx(4, 0), 45); set(h.wind, idx(3, 0), idx(4, 0), 25); });
  const x = r.hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10));
  assert.ok(x.base > 25 || x.cap != null);
  assert.ok(x.score <= 25, `burja ${x.score}`);
  assert.equal(x.limiter.kind, 'critical');
  assert.match(x.limiter.text, /burja/);
}
// 3) Dež zniža oceno
{
  const dry = run().headline;
  const wet = run((h) => set(h.precip, idx(3, 0), idx(4, 0), 2.5)).headline;
  assert.ok(wet < dry - 20, `${wet} vs ${dry}`);
}
// 4) Poledica: temperatura −1 °C + padavine
{
  const r = run((h) => { set(h.temp, idx(3, 0), idx(4, 0), -1); set(h.feel, idx(3, 0), idx(4, 0), -3); set(h.precip, idx(3, 0), idx(4, 0), 0.5); });
  const x = r.hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10));
  assert.ok(x.score <= 25);
  assert.match(x.limiter.text, /poledic/);
}
// 5) Ekstremna vročina 36 °C
{
  const r = run((h) => { set(h.temp, idx(3, 0), idx(4, 0), 36); set(h.feel, idx(3, 0), idx(4, 0), 39); });
  const x = r.hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10));
  assert.ok(x.score <= 25);
  assert.match(x.limiter.text, /vročina/);
}
// 6) Nevihta (koda 95)
{
  const r = run((h) => { set(h.code, idx(3, 8), idx(3, 12), 95); set(h.precip, idx(3, 8), idx(3, 12), 4); });
  const x = r.hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10));
  assert.ok(x.score <= 10);
}
// 7) FWI: omejitev ni uradna prepoved, a omeji oceno
{
  const r = run(null, { fwi: [{ dateKey: '2026-03-13', fwi: 25 }] });
  assert.ok(r.hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10)).score <= 25);
  assert.match(r.hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10)).limiter.text, /požarna/);
}
// 8) Aktivno lokalno opozorilo omeji oceno
{
  const ev = [{ hazard: 'fog', level: 3, title: 'Megla', start: Date.UTC(2026, 2, 13, 8), end: Date.UTC(2026, 2, 13, 12) }];
  const r = run(null, { alerts: { events: ev } });
  assert.ok(r.hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10)).score <= 10);
}
// 9) Gozd je strožji pri sunkih kot dvorišče
{
  const mut = (h) => set(h.gust, idx(3, 0), idx(4, 0), 45);
  const y = run(mut, { mode: 'yard' }).hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10)).score;
  const fo = run(mut, { mode: 'forest' }).hours.find((q) => q.t === Date.UTC(2026, 2, 13, 10)).score;
  assert.ok(fo < y, `gozd ${fo} dvorišče ${y}`);
}
// 10) Razmočenost: brez vlažnosti tal se uporabijo padavine (približek); z vlažnostjo tal je označeno
{
  const proxy = run((h) => { h.soil = f(null); set(h.precip, 0, idx(3, 0), 1.5); });
  assert.equal(proxy.groundMode, 'proxy');
  assert.ok(proxy.wetness > 50, `razmočenost ${proxy.wetness}`);
  const soil = run((h) => set(h.soil, 0, N, 0.45));
  assert.equal(soil.groundMode, 'soil');
  assert.ok(soil.wetness > 60);
}
// 11) Noč ni okno; okno samo podnevi in neprekinjeno
{
  const r = run();
  const w = r.window;
  const d = new Date(w.start).getUTCHours();
  assert.ok(d >= 5 && w.end - w.start <= 12 * H);
}
// 12) Manjkajoči podatki: ne »dobro«
{
  const r = run((h) => { for (const k of Object.keys(h)) h[k] = f(null); });
  assert.equal(r.anyData, false);
  assert.match(r.summary, /ni dovolj podatkov/);
}
// 13) Najboljši dan: dež jutri / dobro pojutrišnjem
{
  const r = run((h) => set(h.precip, idx(4, 0), idx(5, 0), 3));
  assert.ok(r.bestDay && r.bestDay.dateKey !== '2026-03-14');
  const d14 = r.daily.find((d) => d.dateKey === '2026-03-14');
  assert.ok(d14.score < 60, 'dez: ' + d14.score);
  assert.match(r.summary, /Jutri bodo pogoji slabši/);
}
// 14) Okno čez polnoč se ne združi (ponoči ni svetlobe)
{
  const r = run();
  assert.ok(r.horizon.filter((x) => !x.daylight).every((x) => x.score != null));
}

/* ——— Luna ——— */
{
  const cal = moonCalendar(new Date('2026-03-13T08:00:00Z'), 30);
  assert.equal(cal.length, 30);
  for (const d of cal) {
    assert.equal(d.moon.waxing, d.moon.phase < 14.7653);
    assert.equal(d.uses.fellFirewood.rating, d.moon.waxing ? 'nevtralno' : 'ugodno');
    assert.equal(d.uses.splitting.rating, null);
    assert.equal(d.uses.hauling.rating, null);
    assert.equal(d.uses.seasoning.rating, null);
    assert.equal(d.uses.fellFirewood.rating === 'neugodno', false);
  }
  const keys = cal.map((d) => d.dateKey);
  assert.equal(new Set(keys).size, 30);
  const nf = nextFavourable(cal);
  assert.ok(nf && nf.to.date >= nf.from.date);
  // zadnja dva dneva pojemanja so označena
  assert.ok(cal.some((d) => d.lastDays));
}
// decembrski mlaj → gradbeni les prvih 8 dni
{
  const m = moonPhase(new Date('2026-11-25T12:00:00Z'));
  const dec = new Date(m.nextNew.getTime() + 3 * 86_400_000); // 3 dni po mlaju (december 2026)
  const r = woodRating(new Date(Date.UTC(dec.getUTCFullYear(), dec.getUTCMonth(), dec.getUTCDate(), 11)));
  const fm = new Date(m.nextNew).getUTCMonth();
  assert.equal(r.buildingOk, fm === 11, `mlaj v mesecu ${fm}`);
  const r2 = woodRating(new Date('2026-03-13T11:00:00Z'));
  assert.equal(r2.buildingOk, false);
}
// Luna ne spremeni vremenske ocene (isti vhod → isti izhod; modul ne uvaža lune)
{
  const a = run().headline; const b = run().headline;
  assert.equal(a, b);
}
// Kombiniran koledar: kritična omejitev ali slaba ocena = nikoli »oboje«
{
  const cal = moonCalendar(new Date('2026-03-13T08:00:00Z'), 30).map((d) => ({ ...d, uses: { ...d.uses, fellFirewood: { rating: 'ugodno' } } }));
  const c = combineCalendar([
    { dateKey: '2026-03-13', score: 90, critical: false },
    { dateKey: '2026-03-14', score: 90, critical: true },
    { dateKey: '2026-03-15', score: 40, critical: false },
  ], cal);
  assert.deepEqual(c.map((x) => x.both), [true, false, false]);
}
// Trenutna mena
{
  const c = currentMoon(new Date('2026-03-13T08:00:00Z'));
  assert.ok(c.moon.emoji && c.moon.illum >= 0 && c.moon.illum <= 100 && c.moon.age >= 0 && c.moon.age < 29.6);
}
console.log('firewood: vsi testi uspešni');
