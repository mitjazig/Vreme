// Testi astronomskih izračunov proti USNO (tests/fixtures/usno.json). Zagon: node tests/sky.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { A, dayBounds, addDays, compass, localDateKey } from '../js/sky-core.js';
import { sunDay, dayLength, upcomingSeasons, yearDayLengths } from '../js/sky-sun.js';
import { sunriseSunset, moonPhase, localMinutes } from '../js/astro.js';
import { moonDay, moonState, moonAge, nextQuarters, nextApsides, phaseName } from '../js/sky-moon.js';

const ref = JSON.parse(fs.readFileSync(new URL('./fixtures/usno.json', import.meta.url)));
let n = 0;
const test = (name, fn) => {
  try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; }
};
const KOPER = { lat: 45.5481, lon: 13.7302 };
const usnoMs = (date, time, tz) => {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h - tz, mi);
};
const near = (actual, expected, tolMin, label) => {
  assert.ok(actual, `${label}: ni izračunano`);
  const diff = Math.abs(actual.getTime() - expected) / 60_000;
  assert.ok(diff <= tolMin, `${label}: odstopanje ${diff.toFixed(1)} min`);
};

for (const c of ref.days) {
  test(`USNO ${c.name} ${c.date}`, () => {
    const loc = { lat: c.lat, lon: c.lon };
    const s = sunDay(loc, c.date);
    const m = moonDay(loc, c.date);
    const check = (list, phen, actual) => {
      const e = list.find((x) => x.phen === phen);
      if (e) near(actual, usnoMs(c.date, e.time, c.tz), 2, `${c.name} ${phen}`);
      return !!e;
    };
    const sunRise = check(c.sun, 'Rise', s.rise);
    const sunSet = check(c.sun, 'Set', s.set);
    check(c.sun, 'Upper Transit', s.noon);
    check(c.sun, 'Begin Civil Twilight', s.twilight.civil.dawn);
    check(c.sun, 'End Civil Twilight', s.twilight.civil.dusk);
    if (!sunRise) assert.equal(s.rise, null);
    if (!sunSet) assert.equal(s.set, null);
    if (!check(c.moon, 'Rise', m.rise)) assert.equal(m.rise, null);
    if (!check(c.moon, 'Set', m.set)) assert.equal(m.set, null);
    check(c.moon, 'Upper Transit', m.transit);
    const illum = moonState(new Date(usnoMs(c.date, '12:00', c.tz))).illumination * 100;
    assert.ok(Math.abs(illum - parseFloat(c.fracillum)) <= 1, `osvetljenost ${illum.toFixed(1)} vs ${c.fracillum}`);
  });
}

test('glavne mene proti USNO (±3 min)', () => {
  const quarters = nextQuarters(new Date('2027-01-01T00:00:00Z'), ref.phases.length);
  const names = ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'];
  ref.phases.forEach((p, i) => {
    assert.equal(names[quarters[i].quarter], p.phase);
    near(quarters[i].time, Date.UTC(p.year, p.month - 1, p.day, ...p.time.split(':').map(Number)), 3, `${p.phase} ${p.year}-${p.month}-${p.day}`);
  });
});

test('solsticiji in enakonočja 2027 proti USNO (±3 min)', () => {
  const mine = upcomingSeasons(new Date('2027-01-01T00:00:00Z'));
  const usno = ref.seasons2027.filter((e) => e.phenom === 'Equinox' || e.phenom === 'Solstice');
  usno.forEach((e, i) => near(mine[i].time, Date.UTC(e.year, e.month - 1, e.day, ...e.time.split(':').map(Number)), 3, e.phenom));
});

test('somraki so urejeni in na pravih višinah', () => {
  const s = sunDay(KOPER, '2026-12-11');
  const t = s.twilight;
  const order = [t.astronomical.dawn, t.nautical.dawn, t.civil.dawn, s.rise, s.noon, s.set, t.civil.dusk, t.nautical.dusk, t.astronomical.dusk];
  order.reduce((a, b) => { assert.ok(a < b); return b; });
  const obs = new A.Observer(KOPER.lat, KOPER.lon, 0);
  const eq = A.Equator(A.Body.Sun, t.astronomical.dusk, obs, true, true);
  assert.ok(Math.abs(A.Horizon(t.astronomical.dusk, obs, eq.ra, eq.dec).altitude + 18) < 0.05);
  // neodvisna kontrola: JPL Horizons (višina brez refrakcije) za Koper, 11. 12. 2026
  near(t.astronomical.dusk, Date.parse('2026-12-11T17:09:00Z'), 2, 'astronomski somrak');
  assert.ok(s.golden.evening.from < s.set && s.set < s.golden.evening.to);
  assert.equal(s.golden.evening.to.getTime(), s.blue.evening.from.getTime());
});

test('poleti v Tromsøju ni somraka, pozimi ni vzhoda', () => {
  const tromso = { lat: 69.6492, lon: 18.9553 };
  assert.equal(sunDay(tromso, '2027-06-21').dayMinutes, 1440);
  assert.equal(sunDay(tromso, '2027-06-21').twilight.astronomical.dusk, null);
  assert.equal(sunDay(tromso, '2027-12-21').dayMinutes, 0);
});

test('lokalni dan ob prehodu na poletni/zimski čas', () => {
  const h = (k) => { const b = dayBounds(k); return (b.end - b.start) / 3_600_000; };
  assert.equal(h('2027-03-28'), 23);
  assert.equal(h('2027-10-31'), 25);
  assert.equal(h('2027-06-21'), 24);
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-12-31', 1), '2028-01-01');
});

test('dolžina dneva, sprememba, noč in smeri', () => {
  const s = sunDay(KOPER, '2027-06-21');
  assert.ok(s.dayMinutes > 930 && s.dayMinutes < 950);
  assert.ok(Math.abs(s.dayChangeMinutes) < 0.5);
  assert.ok(s.nightMinutes > 490 && s.nightMinutes < 520);
  assert.equal(compass(s.riseAzimuth), 'SV');
  assert.equal(compass(s.setAzimuth), 'SZ');
  assert.ok(sunDay(KOPER, '2027-03-10').dayChangeMinutes > 2);
});

test('letna dolžina dneva: prestopno leto', () => {
  const y = yearDayLengths(KOPER, 2028);
  assert.equal(y.length, 366);
  assert.ok(y.some((d) => d.dateKey === '2028-02-29'));
  const max = y.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  assert.ok(max.dateKey >= '2028-06-19' && max.dateKey <= '2028-06-23');
});

test('mlaj, polna Luna, starost, rastoča/pojemajoča', () => {
  const full = new Date('2026-12-24T01:28:00Z');
  const nw = new Date('2027-01-07T20:24:00Z');
  assert.equal(moonState(full).name, 'Polna luna');
  assert.ok(moonState(full).illumination > 0.99);
  assert.equal(moonState(nw).name, 'Mlaj');
  assert.ok(moonState(nw).illumination < 0.01);
  assert.equal(moonState(new Date('2026-12-14T12:00:00Z')).waxing, true);
  assert.equal(moonState(new Date('2026-12-28T12:00:00Z')).waxing, false);
  assert.ok(moonAge(new Date('2027-01-07T12:00:00Z')) > 29);
  assert.ok(moonAge(new Date('2027-01-08T20:24:00Z')) < 1.01);
  assert.equal(phaseName(45).name, 'Naraščajoči srp');
  assert.equal(phaseName(359).name, 'Mlaj');
});

test('perigej, apogej, deklinacija', () => {
  const a = nextApsides(new Date('2027-01-01T00:00:00Z'));
  assert.ok(a.perigee.distanceKm > 356_000 && a.perigee.distanceKm < 371_000);
  assert.ok(a.apogee.distanceKm > 404_000 && a.apogee.distanceKm < 407_000);
  for (let d = 1; d <= 28; d++) {
    const t = new Date(Date.UTC(2027, 1, d));
    const m = moonState(t);
    assert.ok(Math.abs(m.declination) < 29);
    const later = moonState(new Date(t.getTime() + 3_600_000)).declination;
    assert.equal(m.ascending, later > m.declination);
  }
});

test('dogodki ostanejo znotraj lokalnega dne', () => {
  for (let i = 0; i < 60; i++) {
    const k = addDays('2027-03-01', i);
    const m = moonDay(KOPER, k);
    for (const e of [m.rise, m.set, m.transit]) if (e) assert.equal(localDateKey(e.getTime()), k);
  }
  assert.ok(dayLength(KOPER, '2027-03-28') > 700);
});

/* ——— vmesnik astro.js ——— */
test('astro.js: sunriseSunset po lokalni uri, zaokroženo na minuto', () => {
  const s = sunriseSunset(new Date(2026, 11, 11, 12), 45.4696, 13.9714);
  assert.equal(s.sunrise.getTime() % 60_000, 0);
  assert.equal(s.riseMin, 7 * 60 + 34);
  assert.equal(s.setMin, 16 * 60 + 21);
  assert.equal(s.noonMin, 11 * 60 + 57);
  assert.equal(s.dayMinutes, 527);
  // poleti (CEST) so minute še vedno stenska ura
  const j = sunriseSunset(new Date(2027, 5, 21, 12), 45.5481, 13.7302);
  assert.equal(j.riseMin, 5 * 60 + 16);
  assert.equal(j.setMin, 20 * 60 + 58);
  assert.equal(sunriseSunset(new Date(2027, 5, 21, 12), 69.6492, 18.9553), null);
});

test('astro.js: localMinutes ob prehodu na poletni in zimski čas', () => {
  assert.equal(localMinutes(new Date('2027-03-28T00:30:00Z')), 90);   // 01:30 CET
  assert.equal(localMinutes(new Date('2027-03-28T01:30:00Z')), 210);  // 03:30 CEST (02:xx ne obstaja)
  assert.equal(localMinutes(new Date('2027-10-30T22:30:00Z')), 30);   // 00:30 CEST
  assert.equal(localMinutes(new Date('2027-10-31T01:30:00Z')), 150);  // 02:30 CET (po preklopu)
  assert.equal(localMinutes(new Date('2027-10-31T23:30:00Z')), 30);   // 00:30 CET
});

test('astro.js: moonPhase ohrani pogodbo (dnevi cikla, naslednji dogodki)', () => {
  const m = moonPhase(new Date('2026-12-14T12:00:00Z'));
  assert.ok(m.phase > 4 && m.phase < 6);
  assert.equal(m.illum, Math.round(moonState(new Date('2026-12-14T12:00:00Z')).illumination * 100));
  assert.ok(m.nextFull > new Date('2026-12-14T12:00:00Z') && m.nextNew > m.nextFull);
  near(m.nextFull, Date.UTC(2026, 11, 24, 1, 28), 3, 'naslednja polna luna');
  assert.equal(m.tideEffect, 'normal');
  assert.equal(moonPhase(new Date('2026-12-24T01:28:00Z')).tideEffect, 'spring');
  assert.equal(moonPhase(new Date('2026-12-17T05:42:00Z')).tideEffect, 'neap');
  assert.ok(m.phase < 14.7653 === moonState(new Date('2026-12-14T12:00:00Z')).waxing);
});

console.log(`sky: ${n} testov uspešnih`);
