// Testi arhiviranja napovedi. Zagon: node tests/verif-archive.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSnapshot, isDuplicate, writeSnapshot, MODELS, MAX_LEAD_H } from '../scripts/archive-forecast.mjs';

const H = 3600_000;
const t0 = Date.parse('2026-12-11T00:00Z');
const times = Array.from({ length: 200 }, (_, i) => new Date(t0 + i * H).toISOString().slice(0, 16));
const hourly = {
  time: times,
  temperature_2m_ecmwf_ifs025: times.map((_, i) => i),
  precipitation_ecmwf_ifs025: times.map((_, i) => (i === 10 ? null : 0)),
  temperature_2m_icon_seamless: times.map((_, i) => (i < 150 ? 1 : null)),
};
const runs = Object.fromEntries(Object.entries(MODELS).map(([id, d]) => [id, Object.fromEntries(d.map((x) => [x, t0 - 6 * H]))]));
const fetchedAt = t0 + 8 * H + 23 * 60_000; // 08:23

const s = buildSnapshot(hourly, fetchedAt, runs);
// prva ura, katere cel interval je po 08:23, je 10:00 (09–10); ura 09:00 (08–09) je že v teku
assert.equal(s.start, '2026-12-11T10:00Z');
assert.equal(s.models.ecmwf_ifs025.temp[0], 10);
assert.equal(s.hours, 167); // zadnja ura ≤ 168 h po pridobitvi
assert.ok(Date.parse(s.start) + (s.hours - 1) * H - fetchedAt <= MAX_LEAD_H * H);
// manjkajoče ostane null (ne 0); parametri in modeli brez podatkov se ne zapišejo
assert.equal(s.models.ecmwf_ifs025.precip[0], null);
assert.equal(s.models.ecmwf_ifs025.rh, undefined);
assert.equal(s.models.gfs_seamless, undefined);
assert.equal(s.models.icon_seamless.temp.at(-1), null);
assert.equal(s.models.ecmwf_ifs025.runs.ecmwf_ifs025, '2026-12-10T18:00Z');

// preteklih ur ne arhiviramo
assert.throws(() => buildSnapshot(hourly, t0 + 500 * H, runs), /prihodnjih/);
assert.throws(() => buildSnapshot({ time: times }, fetchedAt, runs), /Noben model/);

// dvojniki
const last = { fetchedAt: s.fetchedAt, runs: Object.fromEntries(Object.entries(s.models).map(([k, m]) => [k, m.runs])) };
const later = buildSnapshot(hourly, fetchedAt + 12 * H, runs);
assert.equal(isDuplicate(last, later), true);
const newRun = buildSnapshot(hourly, fetchedAt + 12 * H, { ...runs, ecmwf_ifs025: { ecmwf_ifs025: t0 + 6 * H } });
assert.equal(isDuplicate(last, newRun), false);
assert.equal(isDuplicate(undefined, s), false);
const unknown = buildSnapshot(hourly, fetchedAt + 12 * H, {});
assert.equal(isDuplicate(last, unknown), false);
assert.equal(isDuplicate(last, buildSnapshot(hourly, fetchedAt + 60_000, {})), true);

// zapis: datoteka + indeks, dvojnik se ne zapiše
const dir = mkdtempSync(join(tmpdir(), 'arhiv-'));
try {
  assert.equal(writeSnapshot(dir, s), 'archive/2026/12/2026-12-11T0823.json');
  assert.equal(writeSnapshot(dir, later), null);
  assert.ok(writeSnapshot(dir, newRun));
  const index = JSON.parse(readFileSync(join(dir, 'archive', 'index.json'), 'utf8'));
  assert.equal(index.snapshots.length, 2);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('verif-archive: vsi testi uspešni');
