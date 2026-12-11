/** Izbrana lokacija za stran Nebo: privzeto postaja, sicer priljubljeni/nedavni kraji ali lega naprave. */
import { STATION_LAT, STATION_LON } from './astro.js';
import { getFavourites, getRecent } from './places-store.js';

const KEY = 'vreme_sky_loc';
export const STATION = { name: 'IKOPER43 · Rakitovec', lat: STATION_LAT, lon: STATION_LON };
const KOPER = { name: 'Koper', lat: 45.5481, lon: 13.7302 };

export function validLocation(p) {
  const lat = Number(p?.lat);
  const lon = Number(p?.lon);
  if (p?.lat == null || p?.lon == null || p.lat === '' || p.lon === '') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon, name: String(p.name || `${lat.toFixed(2)}, ${lon.toFixed(2)}`).slice(0, 80) };
}

const same = (a, b) => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

/** Vrstni red: naslov (?lat&lon&name) → zadnja izbira → postaja. */
export function initialLocation() {
  const q = new URLSearchParams(location.search);
  const fromUrl = validLocation({ lat: q.get('lat'), lon: q.get('lon'), name: q.get('name') });
  if (fromUrl) return fromUrl;
  try {
    return validLocation(JSON.parse(localStorage.getItem(KEY))) ?? STATION;
  } catch {
    return STATION;
  }
}

export function saveLocation(loc) {
  try { localStorage.setItem(KEY, JSON.stringify(loc)); } catch { /* zasebni način */ }
}

/** Seznam za izbirnik; trenutna lokacija je vedno vključena. */
export function locationOptions(current) {
  const list = [];
  for (const p of [STATION, KOPER, ...getFavourites(), ...getRecent(), current]) {
    if (!list.some((x) => same(x, p))) list.push(p);
  }
  return { list, selected: list.findIndex((x) => same(x, current)) };
}

export function deviceLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Naprava ne podpira določanja lege.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ name: 'Moja lokacija', lat: p.coords.latitude, lon: p.coords.longitude }),
      () => reject(new Error('Lege ni bilo mogoče določiti.')),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  });
}
