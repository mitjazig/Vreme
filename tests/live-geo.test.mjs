// Testi geografskih pomočnikov. Zagon: node tests/live-geo.test.mjs
import assert from 'node:assert/strict';
import { haversineKm, bearingDeg, compassSl, describePoint, formatKm, wmsSlot, isoNoMs, STATION, RINGS_KM } from '../js/live-geo.js';

// znane razdalje
assert.ok(Math.abs(haversineKm(0, 0, 0, 1) - 111.195) < 0.05);              // 1° ekvatorja
assert.ok(Math.abs(haversineKm(46.0569, 14.5058, 45.5481, 13.7302) - 82.556) < 0.05); // Ljubljana–Koper (neodvisen izračun)
assert.equal(haversineKm(45, 13, 45, 13), 0);
// simetrija
assert.ok(Math.abs(haversineKm(45.47, 13.97, 46.05, 14.5) - haversineKm(46.05, 14.5, 45.47, 13.97)) < 1e-9);
// azimut
assert.ok(Math.abs(bearingDeg(45, 13, 46, 13) - 0) < 0.01);                 // sever
assert.ok(Math.abs(bearingDeg(45, 13, 44, 13) - 180) < 0.01);               // jug
assert.ok(Math.abs(bearingDeg(0, 13, 0, 14) - 90) < 0.01);                  // vzhod
assert.ok(Math.abs(bearingDeg(0, 14, 0, 13) - 270) < 0.01);                 // zahod
assert.equal(compassSl(0), 'S'); assert.equal(compassSl(44), 'SV'); assert.equal(compassSl(181), 'J');
assert.equal(compassSl(359), 'S'); assert.equal(compassSl(-90), 'Z');
// točka 10 km severno od postaje
const north = describePoint(STATION.lat + 10 / 111.195, STATION.lon);
assert.ok(Math.abs(north.km - 10) < 0.05 && north.dir === 'S');
assert.deepEqual(RINGS_KM, [5, 10, 25, 50, 100]);
assert.equal(formatKm(4.26), '4,3 km'); assert.equal(formatKm(24.6), '25 km');
// časovna rezina: 12:07 UTC − 10 min = 11:57 → 11:55
const t = Date.UTC(2026, 11, 9, 12, 7, 31);
assert.equal(isoNoMs(wmsSlot(t)), '2026-12-09T11:55:00Z');
assert.equal(isoNoMs(wmsSlot(Date.UTC(2026, 11, 9, 12, 10, 0))), '2026-12-09T12:00:00Z');
assert.equal(isoNoMs(wmsSlot(Date.UTC(2026, 11, 9, 0, 3, 0))), '2026-12-08T23:50:00Z'); // čez polnoč
console.log('live-geo: vsi testi uspešni');
