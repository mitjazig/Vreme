/**
 * Skupno jedro astronomskih izračunov. Edino mesto (poleg sky-sun/sky-moon), ki uvaža knjižnico
 * Astronomy Engine (vendor/astronomy.js, MIT). Čiste funkcije, brez omrežja – delujejo brez povezave.
 * Dnevi so koledarski dnevi v Europe/Ljubljana (23, 24 ali 25 ur).
 */
import * as A from '../vendor/astronomy.js';
import { localDateKey, zonedMs } from './alerts-engine.js';

export { A, localDateKey, zonedMs };
export const TZ = 'Europe/Ljubljana';
export const DAY = 86_400_000;

export function addDays(dateKey, n) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Začetek in konec lokalnega dne v ms (UTC). */
export function dayBounds(dateKey) {
  return { start: zonedMs(dateKey, 0), end: zonedMs(addDays(dateKey, 1), 0) };
}

export const observer = (loc) => new A.Observer(loc.lat, loc.lon, 0);

const within = (t, end) => (t && t.date.getTime() < end ? t.date : null);

/** Vzhod (+1) ali zahod (−1) zgornjega roba telesa znotraj dneva; null, če ga ta dan ni. */
export function riseSet(body, loc, direction, dateKey) {
  const { start, end } = dayBounds(dateKey);
  return within(A.SearchRiseSet(body, observer(loc), direction, new Date(start), (end - start) / DAY), end);
}

/** Trenutek, ko središče telesa med dvigom (+1) ali spustom (−1) doseže višino `alt` (°). */
export function atAltitude(body, loc, direction, dateKey, alt) {
  const { start, end } = dayBounds(dateKey);
  return within(A.SearchAltitude(body, observer(loc), direction, new Date(start), (end - start) / DAY, alt), end);
}

/** Zgornji prehod čez meridian znotraj dneva: { time, altitude } ali null. */
export function transit(body, loc, dateKey) {
  const { start, end } = dayBounds(dateKey);
  const ev = A.SearchHourAngle(body, observer(loc), 0, new Date(start));
  if (ev.time.date.getTime() >= end) return null;
  return { time: ev.time.date, altitude: position(body, loc, ev.time.date).altitude };
}

/** Navidezna višina (z običajno refrakcijo) in azimut (0° = sever, 90° = vzhod), topocentrično. */
export function position(body, loc, date) {
  const obs = observer(loc);
  const eq = A.Equator(body, date, obs, true, true);
  const h = A.Horizon(date, obs, eq.ra, eq.dec, 'normal');
  return { altitude: h.altitude, azimuth: h.azimuth };
}

/** Pot telesa čez dan v korakih po `stepMin` minut. */
export function dayPath(body, loc, dateKey, stepMin = 10) {
  const { start, end } = dayBounds(dateKey);
  const out = [];
  for (let t = start; t <= end; t += stepMin * 60_000) {
    out.push({ time: new Date(t), ...position(body, loc, new Date(t)) });
  }
  return out;
}

const DIRS = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'];
/** Slovenska oznaka strani neba za azimut. */
export const compass = (az) => DIRS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];

const memoMap = new Map();
/** Predpomnilnik izračunov v pomnilniku (omejen, da ne raste v nedogled). */
export function memo(key, fn) {
  if (!memoMap.has(key)) {
    if (memoMap.size > 200) memoMap.delete(memoMap.keys().next().value);
    memoMap.set(key, fn());
  }
  return memoMap.get(key);
}
export const locKey = (loc) => `${loc.lat.toFixed(4)},${loc.lon.toFixed(4)}`;
