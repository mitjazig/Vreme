/** Geografski pomočniki za »Vreme v živo« (čiste funkcije). Postaja: IKOPER43 (koordinate iz astro.js). */
import { STATION_LAT, STATION_LON } from './astro.js';

export const STATION = { lat: STATION_LAT, lon: STATION_LON, name: 'IKOPER43 · Rakitovec' };
export const RINGS_KM = [5, 10, 25, 50, 100];
const R_EARTH_KM = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;

/** Haversinova razdalja po veliki krožnici (km). */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Začetni azimut od točke 1 proti točki 2 (° od severa, 0–360). */
export function bearingDeg(lat1, lon1, lat2, lon2) {
  const dLon = rad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const DIRS = ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'];
/** Smer neba (kje je točka glede na postajo), 8 smeri. */
export const compassSl = (deg) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export function formatKm(km) {
  return km < 10 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km)} km`;
}

/** Razdalja in smer točke od postaje. */
export function describePoint(lat, lon, from = STATION) {
  const km = haversineKm(from.lat, from.lon, lat, lon);
  const bearing = bearingDeg(from.lat, from.lon, lat, lon);
  return { km, bearing, dir: compassSl(bearing) };
}

/**
 * Časovna rezina za EUMETSAT WMS (korak 5 min). Zadnji podatki so na voljo z zakasnitvijo,
 * zato od `now` odštejemo `latencyMin`. Vrne ms UTC začetka rezine.
 */
export function wmsSlot(now, stepMin = 5, latencyMin = 10) {
  const step = stepMin * 60_000;
  return Math.floor((now - latencyMin * 60_000) / step) * step;
}

export const isoNoMs = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
