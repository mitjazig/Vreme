// Zagon: node tests/alerts.test.mjs   (sintetični podatki – NISO del produkcije)
import assert from 'node:assert/strict';
import { evaluateAlerts, zonedMs, localHour, validateSeaLevel, alertSentences, whenText } from '../js/alerts-engine.js';
import { uncertaintyFor } from '../js/alerts-config.js';

const H = 3600_000;
const N = 96;
const mk = (start) => Array.from({ length: N }, (_, i) => start + i * H);
const fill = (v) => Array.from({ length: N }, () => v);

/** Miren dan: brez nevarnosti; vsi modeli imajo vse spremenljivke. */
function calmModel() {
  return {
    temp: fill(10), feel: fill(10), dew: fill(5), cloud: fill(60), precip: fill(0), showers: fill(0),
    code: fill(3), gust: fill(15), wind: fill(8), dir: fill(200 + 90), wind850: fill(20), dir850: fill(270),
    cape: fill(20), cin: fill(10), li: fill(2), vis: fill(20000), pressure: fill(1015), soil: fill(8),
  };
}
function scenario({ start = Date.UTC(2026, 11, 9, 12), mutate, models = ['ECMWF', 'ICON', 'GFS'], fwi = null, marine = null, now } = {}) {
  const times = mk(start);
  const m = {};
  for (const n of models) m[n] = calmModel();
  if (mutate) mutate(m, times);
  return { now: now ?? start, fetchedAt: (now ?? start) - 10 * 60_000, times, models: m, marine, tideAstro: null, fwi, errors: {} };
}
const set = (arr, from, to, v) => { for (let i = from; i < to; i++) arr[i] = v; };
const ev = (r, id) => r.events.filter((e) => e.hazard === id);

// 1) Običajno vreme: brez dogodkov, podatki na voljo
{
  const r = evaluateAlerts(scenario());
  assert.equal(r.anyData, true);
  assert.equal(r.events.length, 0);
  assert.equal(r.hazards.bora.status, 'ok');
  assert.equal(r.hazards.waves.status, 'nodata');     // morja ni → NE »ni nevarnosti«
  assert.ok(r.noData.includes('waves'));
}

// 2) Močna burja: smer 40°, sunki 80 km/h med 18. in 23. uro (lokalno) – vsi trije modeli
{
  const start = Date.UTC(2026, 11, 9, 12);                  // 13:00 lokalno
  const r = evaluateAlerts(scenario({ start, mutate: (m) => {
    for (const n of Object.keys(m)) { set(m[n].gust, 5, 11, 80); set(m[n].dir, 5, 11, 40); set(m[n].wind, 5, 11, 45); }
  } }));
  const b = ev(r, 'bora');
  assert.equal(b.length, 1, 'ena sklenjena burja');
  assert.equal(b[0].level, 2);                              // 80 km/h ≥ 72 (povečana), < 90
  assert.equal(b[0].peakValue, 80);
  assert.equal(localHour(b[0].start), 18);
  assert.equal(localHour(b[0].end), 0);                     // konec ob polnoči (izključno)
  assert.equal(b[0].agreement.agree, 3);
  assert.equal(b[0].uncertainty.label, 'nizka');
  assert.equal(ev(r, 'jugo').length, 0);
  assert.match(alertSentences(r)[0], /^Burja: danes od 18\. ure do polnoči \(vrh okoli 2[01]\., 80 km\/h\)/);
}

// 2b) Burja samo 1 uro → ni dogodka (min. trajanje 2 h)
{
  const r = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].gust, 5, 6, 80); set(m[n].dir, 5, 6, 40); } } }));
  assert.equal(ev(r, 'bora').length, 0);
}

// 2c) Jugo se ne zamenja z burjo
{
  const r = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].gust, 5, 10, 80); set(m[n].dir, 5, 10, 150); } } }));
  assert.equal(ev(r, 'bora').length, 0);
  assert.equal(ev(r, 'jugo').length, 1);
}

// 3) Intenzivne padavine: 25 mm/h tri ure
{
  const r = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) set(m[n].precip, 4, 7, 25); } }));
  const e = ev(r, 'rainIntense');
  assert.equal(e.length, 1);
  assert.equal(e[0].level, 2);                              // 25 mm/h ≥ 20 (povečana); 6 h vsota 75 < 80
  assert.ok(e[0].level >= 2);
  assert.equal(e[0].hours, 3);
}

// 3b) Dolgotrajne padavine: 3 mm/h 24 ur → 72 mm/24 h = stopnja 2; konec = konec dežja (ne ure po njem)
{
  const r = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) set(m[n].precip, 2, 26, 3); } }));
  const e = ev(r, 'rainProlonged');
  assert.equal(e.length, 1);
  assert.equal(e[0].level, 2);
  assert.ok(e[0].end <= r.now + 26 * H, 'konec ni po koncu dežja');
}

// 4) Nevihtni potencial: CAPE 1500 + LI −5 + plohe → povečana; brez sprožilca največ stopnja 1; CIN zniža
{
  const mkStorm = (extra = {}) => scenario({ mutate: (m) => { for (const n of Object.keys(m)) {
    set(m[n].cape, 6, 10, 1500); set(m[n].li, 6, 10, -5); set(m[n].showers, 6, 10, 1.5); Object.assign(m[n], extra);
  } } });
  const a = ev(evaluateAlerts(mkStorm()), 'thunder');
  assert.equal(a.length, 1); assert.equal(a[0].level, 2);
  const noTrig = ev(evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].cape, 6, 10, 1500); set(m[n].li, 6, 10, -5); } } })), 'thunder');
  assert.equal(noTrig[0].level, 1);
  const cin = ev(evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) {
    set(m[n].cape, 6, 10, 1500); set(m[n].li, 6, 10, -5); set(m[n].showers, 6, 10, 1.5); set(m[n].cin, 6, 10, 150); } } })), 'thunder');
  assert.equal(cin[0].level, 1);                            // 2 − 1
  assert.ok(!/%/.test(a[0].note), 'brez odstotkov verjetnosti');
}

// 5) Pozeba: marec, ponoči, jasno in mirno, T2m 1 °C → ocena tal −1,5 °C → stopnja 1; pozimi (december) ni pozebe
{
  const start = Date.UTC(2027, 2, 15, 18);                  // 15. 3. 2027, 19:00 lokalno
  const r = evaluateAlerts(scenario({ start, mutate: (m) => { for (const n of Object.keys(m)) {
    set(m[n].temp, 4, 12, 1); set(m[n].cloud, 4, 12, 10); set(m[n].wind, 4, 12, 3); } } }));
  const f = ev(r, 'frost');
  assert.equal(f.length, 1);
  assert.ok(f[0].level >= 1);
  const winter = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].temp, 4, 12, -4); set(m[n].cloud, 4, 12, 10); set(m[n].wind, 4, 12, 3); } } }));
  assert.equal(ev(winter, 'frost').length, 0);
  assert.ok(ev(winter, 'cold').length === 0 || ev(winter, 'cold')[0].level <= 1);
}

// 6) Več sočasnih nevarnosti: urejanje po stopnji
{
  const r = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) {
    set(m[n].gust, 8, 14, 95); set(m[n].dir, 8, 14, 50);
    set(m[n].cape, 8, 12, 1200); set(m[n].li, 8, 12, -4); set(m[n].showers, 8, 12, 2); set(m[n].precip, 8, 12, 12);
  } } }));
  assert.ok(r.events.length >= 3);
  for (let i = 1; i < r.events.length; i++) assert.ok(r.events[i - 1].level >= r.events[i].level);
  assert.equal(r.events[0].hazard, 'bora');                 // 95 km/h → stopnja 3
  assert.equal(r.top.hazard, 'bora');
}

// 7) Manjkajoči podatki: samo temperatura → burja »ni podatkov«, ne »brez tveganja«
{
  const r = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) { delete m[n].gust; delete m[n].dir; } } }));
  assert.equal(r.hazards.bora.status, 'nodata');
  assert.equal(r.hazards.jugo.status, 'nodata');
  assert.equal(r.hazards.heat.status, 'ok');
}

// 7b) Vidnost samo pri enem modelu: ujemanje 1/1, negotovost visoka, stopnja omejena (ne 3);
//     brez nasičenega zraka (T − rosišče velika) megle ni
{
  const foggy = evaluateAlerts(scenario({ mutate: (m) => { delete m.ECMWF.vis; delete m.ICON.vis; set(m.GFS.vis, 5, 9, 120); set(m.GFS.dew, 5, 9, 9.6); set(m.GFS.wind, 5, 9, 5); } }));
  const f = ev(foggy, 'fog');
  assert.equal(f.length, 1);
  assert.equal(f[0].agreement.total, 1);
  assert.equal(f[0].uncertainty.label, 'visoka');
  assert.equal(f[0].level, 1, '120 m bi bilo stopnja 3, pri enem modelu največ 1');
  const dry = evaluateAlerts(scenario({ mutate: (m) => { delete m.ECMWF.vis; delete m.ICON.vis; set(m.GFS.vis, 5, 9, 120); } }));
  assert.equal(ev(dry, 'fog').length, 0, 'suh zrak (T − rosišče 5 °C) ni megla');
}

// 8) Nedostopen API: brez modelov → anyData false, brez dogodkov, vse »ni podatkov«
{
  const input = scenario(); input.models = {}; input.errors = { forecast: 'HTTP 500' };
  const r = evaluateAlerts(input);
  assert.equal(r.anyData, false);
  assert.equal(r.events.length, 0);
  assert.ok(Object.values(r.hazards).every((h) => h.status === 'nodata' || h.status === 'disabled'));
}

// 9) Zastareli podatki
{
  const s = scenario(); s.fetchedAt = s.now - 4 * H;
  assert.equal(evaluateAlerts(s).stale, true);
  const f = scenario(); f.fetchedAt = f.now - 20 * 60_000;
  assert.equal(evaluateAlerts(f).stale, false);
}

// 10) Dogodek čez polnoč: eno združeno opozorilo (ne dve)
{
  const start = Date.UTC(2026, 11, 9, 18);                  // 19:00 lokalno
  const r = evaluateAlerts(scenario({ start, mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].gust, 3, 9, 85); set(m[n].dir, 3, 9, 30); } } }));
  const b = ev(r, 'bora');
  assert.equal(b.length, 1);
  assert.equal(b[0].hours, 6);
  assert.match(whenText(b[0], r.now), /od danes 22\. ure do jutri 4\. ure/);
}

// 10b) Vrzel 2 uri se zapre v en dogodek; vrzel 4 ur loči dogodka
{
  const gapped = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].gust, 4, 7, 80); set(m[n].gust, 9, 12, 80); set(m[n].dir, 4, 12, 40); } } }));
  assert.equal(ev(gapped, 'bora').length, 1);
  const split = evaluateAlerts(scenario({ mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].gust, 4, 7, 80); set(m[n].gust, 12, 15, 80); set(m[n].dir, 4, 15, 40); } } }));
  assert.equal(ev(split, 'bora').length, 2);
}

// 11) Prehod med časoma: lokalne ure in dolžine dni
{
  // Jesen: 25. 10. 2026 ima 25 ur (CEST → CET ob 03:00 lokalno)
  const d0 = zonedMs('2026-10-25', 0);
  const d1 = zonedMs('2026-10-26', 0);
  assert.equal((d1 - d0) / H, 25);
  assert.equal(d0, Date.UTC(2026, 9, 24, 22));
  // Pomlad: 28. 3. 2027 ima 23 ur
  assert.equal((zonedMs('2027-03-29', 0) - zonedMs('2027-03-28', 0)) / H, 23);
  assert.equal(localHour(Date.UTC(2027, 2, 28, 0, 30)), 1);
  assert.equal(localHour(Date.UTC(2027, 2, 28, 1, 30)), 3);   // 02:xx ne obstaja
  // Dogodek, ki prečka prehod: ura-za-uro v UTC je neprekinjena → en dogodek
  const start = Date.UTC(2027, 2, 27, 20);
  const r = evaluateAlerts(scenario({ start, mutate: (m) => { for (const n of Object.keys(m)) { set(m[n].gust, 2, 10, 80); set(m[n].dir, 2, 10, 40); } } }));
  const b = ev(r, 'bora');
  assert.equal(b.length, 1);
  assert.equal(b[0].hours, 8);
}

// 12) FWI (dnevni indeks): zelo visok → opozorilo, brez ur vrha
{
  const r = evaluateAlerts(scenario({ fwi: [{ dateKey: '2026-12-09', fwi: 3 }, { dateKey: '2026-12-10', fwi: 25 }, { dateKey: '2026-12-11', fwi: 12 }] }));
  const f = ev(r, 'fire');
  assert.equal(f.length, 1);
  assert.equal(f[0].level, 2);
  assert.equal(f[0].daily, true);
}

// 13) Gladina morja: uporabi se samo, če se ujema z astronomsko plimo
{
  const times = mk(Date.UTC(2026, 11, 9, 0));
  const astro = { times, level: times.map((_, i) => 0.3 * Math.sin((i / 12.42) * 2 * Math.PI)) };
  const good = { times, wave: fill(0.1), seaLevel: astro.level.map((v) => v + 0.1) };
  const bad = { times, wave: fill(0.1), seaLevel: times.map((_, i) => Math.sin(i * 1.7)) };
  assert.equal(validateSeaLevel(good, astro).ok, true);
  assert.equal(validateSeaLevel(bad, astro).ok, false);
  const s = scenario({ marine: bad }); s.tideAstro = astro;
  const r = evaluateAlerts(s);
  assert.equal(r.hazards.tide.status, 'disabled');
  assert.equal(r.hazards.waves.status, 'ok');
}

// 14) Negotovost: iz ujemanja, ne iz odstotkov
assert.equal(uncertaintyFor(3, 3).label, 'nizka');
assert.equal(uncertaintyFor(2, 3).label, 'srednja');
assert.equal(uncertaintyFor(1, 3).label, 'visoka');
assert.equal(uncertaintyFor(1, 1).label, 'visoka');

// 15) Neskladje modelov: samo informativno (stopnja 1), ne vpliva na »top«
{
  const r = evaluateAlerts(scenario({ mutate: (m) => { set(m.GFS.temp, 5, 12, 18); } }));
  const d = ev(r, 'disagree');
  assert.equal(d.length, 1);
  assert.equal(d[0].level, 1);
  assert.equal(r.top, null);
}

console.log('alerts: vsi testi uspešni');
