// Testi povzetka in izvoza (10F). Zagon: node tests/klima-10f.test.mjs
import assert from 'node:assert/strict';
import * as B from '../js/klima-brief.js';
import { addDays } from '../js/agro-water.js';

const map = new Map();
for (let k = '1990-12-01'; k <= '2026-06-15'; k = addDays(k, 1)) {
  const warm = k >= '2025-01-01' ? 2 : 0;
  map.set(k, { key: k, tmean: 10 + warm, tmax: 15 + warm, tmin: 5 + warm, p: 2 });
}
const period = [1991, 2020];

assert.equal(B.briefWindow(2026, 7, '2026-06-15'), null);
{
  const w = B.briefWindow(2026, 6, '2026-06-15');
  assert.equal(w.to, '2026-06-15'); assert.equal(w.partial, true); assert.equal(w.label, 'junij 2026');
  assert.equal(B.briefWindow(2025, 2, '2026-06-15').to, '2025-02-28');
  assert.equal(B.briefWindow(2025, 0, '2026-06-15').to, '2025-12-31');
}
{
  const w = B.briefWindow(2025, 0, '2026-06-15');
  const b = B.makeBrief(map, w, period, 1991);
  const t = b.sentences.join(' ');
  assert.ok(t.includes('12,0 °C') && t.includes('2,0 °C nad običajno'), t);
  assert.ok(t.includes('1. najtoplejše'), t);
  assert.ok(t.includes('približno običajno'), t);
  assert.ok(!t.includes('še ni zaključen'), t);
}
{
  const b = B.makeBrief(map, B.briefWindow(2026, 6, '2026-06-15'), period, 1991);
  assert.ok(b.sentences[0].includes('še ni zaključen'));
}
// manjkajoči podatki niso ničla
{
  const holes = new Map(map); for (let i = 0; i < 20; i++) holes.delete(addDays('2025-03-01', i));
  const t = B.makeBrief(holes, B.briefWindow(2025, 3, '2026-06-15'), period, 1991).sentences.join(' ');
  assert.ok(t.includes('ni mogoče izračunati'), t); assert.ok(!t.includes('0 mm'), t);
}
// izvoz
{
  const w = B.briefWindow(2025, 3, '2026-06-15');
  const meta = B.metadata({ location: { label: 'X', lat: 1, lon: 2, elevation: 3 }, win: w, period, generated: 'zdaj' });
  const rows = B.dailyRows(map, w);
  assert.equal(rows.length, 31);
  const csv = B.toCsv(meta, [{ key: '2025-03-01', tmean: 1.234, tmax: null, tmin: -2, p: 0 }]).split('\r\n');
  assert.equal(csv.at(-1), '2025-03-01;1,23;;-2;0');
  assert.ok(csv[0].startsWith('# vir: Reanaliza ERA5'));
  const j = JSON.parse(B.toJson(meta, B.makeBrief(map, w, period, 1991), rows));
  assert.equal(j.dnevni_podatki.length, 31); assert.equal(j.metapodatki.licenca, 'CC BY 4.0'); assert.equal(j.anomalija_temperature_C, 2);
}
console.log('klima-10f: vsi testi uspešni');
