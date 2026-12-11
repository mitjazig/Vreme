/**
 * astro.js – Vmesnik za Sonce in Luno, ki ga uporablja preostala aplikacija.
 * Postaja: IKOPER43 · Rakitovec, Slovenija
 *
 * Izračuni so efemeride iz sky-sun.js / sky-moon.js (Astronomy Engine).
 */
import { zonedMs, localDateKey, DAY } from './sky-core.js';
import { sunDay } from './sky-sun.js';
import { moonState, nextPhaseTime, SYNODIC } from './sky-moon.js';

export const STATION_LAT = 45.469639;  // IKOPER43 °N (WU)
export const STATION_LON = 13.971358;  // IKOPER43 °E (WU)

// ——— SONCE ——————————————————————————————————————————————

/**
 * Sončni vzhod, zahod, poldne in dolžina dneva
 * @param {Date}   date  – datum (čas se ignorira)
 * @param {number} lat   – geografska širina v °N
 * @param {number} lon   – geografska dolžina v °E
 * @returns {{ sunrise: Date, sunset: Date, noon: Date, dayMinutes: number,
 *   riseMin: number, setMin: number, noonMin: number } | null}
 *   *Min so minute od lokalne polnoči (Europe/Ljubljana).
 */
export function sunriseSunset(date, lat = STATION_LAT, lon = STATION_LON) {
  const p = (v) => String(v).padStart(2, '0');
  const key = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
  const s = sunDay({ lat, lon }, key);
  if (!s.rise || !s.set) return null; // polarni dan ali noč
  // zaokroženo na najbližjo minuto, da se prikazi na vseh straneh ujemajo
  const round = (d) => new Date(Math.round(d.getTime() / 60_000) * 60_000);
  const [sunrise, sunset, noon] = [s.rise, s.set, s.noon].map(round);
  return {
    sunrise,
    sunset,
    noon,
    dayMinutes: Math.round(s.dayMinutes),
    riseMin:    localMinutes(sunrise),
    setMin:     localMinutes(sunset),
    noonMin:    localMinutes(noon),
  };
}

/** Minute od lokalne polnoči po stenski uri (Europe/Ljubljana). */
export function localMinutes(date) {
  const key = localDateKey(date.getTime());
  let h = 23;
  while (h > 0 && zonedMs(key, h) > date.getTime()) h--;
  return h * 60 + (date.getTime() - zonedMs(key, h)) / 60_000;
}

/**
 * Zlata ura – 60 min po vzhodu in pred zahodom
 */
export function goldenHour(sunrise, sunset) {
  if (!sunrise || !sunset) return null;
  return {
    mornStart: sunrise,
    mornEnd:   new Date(sunrise.getTime() + 60 * 60_000),
    evStart:   new Date(sunset.getTime()  - 60 * 60_000),
    evEnd:     sunset,
  };
}

// ——— LUNA ——————————————————————————————————————————————

/**
 * Stanje Lune za dani trenutek.
 * `phase` je lega v ciklu, izražena v dnevih (0 = mlaj, ~14,77 = polna Luna),
 * izračunana iz dejanske elongacije.
 */
export function moonPhase(date = new Date()) {
  const m = moonState(date);
  const phase = (m.elongation / 360) * SYNODIC;
  const nextFull = nextPhaseTime(180, date);
  const nextNew = nextPhaseTime(0, date);
  const quarter = SYNODIC / 4;

  return {
    phase,
    illum: Math.round(m.illumination * 100),
    name: m.name,
    emoji: m.emoji,
    daysToFull: +((nextFull - date) / DAY).toFixed(1),
    daysToNew:  +((nextNew - date) / DAY).toFixed(1),
    nextFull,
    nextNew,
    /** Vpliv na plimo: spring (polna/mlaj) ali neap (četrtini) */
    tideEffect: (phase < 2 || phase > SYNODIC - 2 || Math.abs(phase - 2 * quarter) < 2) ? 'spring'
              : (Math.abs(phase - quarter) < 2 || Math.abs(phase - 3 * quarter) < 2) ? 'neap'
              : 'normal',
  };
}
