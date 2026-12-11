/** Luna: mena, osvetljenost, starost, vzhod/zahod, oddaljenost, deklinacija, prihajajoči dogodki. */
import { A, DAY, riseSet, transit, position, memo, locKey } from './sky-core.js';

export const SYNODIC = 29.530_588_67;
const MOON = A.Body.Moon;
/** Glavna mena (mlaj, krajec, ščip) velja ±12° elongacije (približno ±1 dan) okoli natančnega trenutka. */
const PRINCIPAL_HALF_WIDTH = 12;

/** Ime mene iz elongacije Lune od Sonca (0° mlaj, 180° polna Luna). */
export function phaseName(elongation) {
  const e = ((elongation % 360) + 360) % 360;
  const near = (x) => Math.abs(((e - x + 540) % 360) - 180) <= PRINCIPAL_HALF_WIDTH;
  if (near(0)) return { name: 'Mlaj', emoji: '🌑' };
  if (near(90)) return { name: 'Prva četrtina', emoji: '🌓' };
  if (near(180)) return { name: 'Polna luna', emoji: '🌕' };
  if (near(270)) return { name: 'Zadnja četrtina', emoji: '🌗' };
  if (e < 90) return { name: 'Naraščajoči srp', emoji: '🌒' };
  if (e < 180) return { name: 'Naraščajoča luna', emoji: '🌔' };
  if (e < 270) return { name: 'Pojemajoča luna', emoji: '🌖' };
  return { name: 'Pojemajoči srp', emoji: '🌘' };
}

/** Naslednji trenutek dane elongacije po `date`. */
export const nextPhaseTime = (elongation, date) => A.SearchMoonPhase(elongation, date, 40).date;

/** Zadnji mlaj pred `date`. */
export function previousNewMoon(date) {
  let t = nextPhaseTime(0, new Date(date.getTime() - 31 * DAY));
  for (;;) {
    const next = nextPhaseTime(0, new Date(t.getTime() + DAY));
    if (next > date) return t;
    t = next;
  }
}

/** Geocentrična deklinacija (°) za ekvinokcij datuma. */
function declination(date) {
  const time = A.MakeTime(date);
  const vec = A.RotateVector(A.Rotation_EQJ_EQD(time), A.GeoVector(MOON, time, true));
  return A.EquatorFromVector(vec).dec;
}

/** Stanje Lune v danem trenutku (neodvisno od kraja). */
export function moonState(date) {
  const elongation = A.MoonPhase(date);
  const dec = declination(date);
  return {
    elongation,
    illumination: A.Illumination(MOON, date).phase_fraction,
    waxing: elongation < 180,
    distanceKm: A.GeoVector(MOON, date, true).Length() * A.KM_PER_AU,
    declination: dec,
    /** dvigajoča = deklinacija narašča (ni isto kot rastoča) */
    ascending: declination(new Date(date.getTime() + 3_600_000)) > dec,
    ...phaseName(elongation),
  };
}

export const moonAge = (date) => (date - previousNewMoon(date)) / DAY;

export function moonDay(loc, dateKey) {
  return memo(`moon:${locKey(loc)}:${dateKey}`, () => {
    const rise = riseSet(MOON, loc, +1, dateKey);
    const set = riseSet(MOON, loc, -1, dateKey);
    const top = transit(MOON, loc, dateKey);
    return {
      dateKey,
      rise,
      set,
      transit: top?.time ?? null,
      transitAltitude: top?.altitude ?? null,
      riseAzimuth: rise ? position(MOON, loc, rise).azimuth : null,
      setAzimuth: set ? position(MOON, loc, set).azimuth : null,
    };
  });
}

const QUARTERS = [
  { name: 'Mlaj', emoji: '🌑' },
  { name: 'Prva četrtina', emoji: '🌓' },
  { name: 'Polna luna', emoji: '🌕' },
  { name: 'Zadnja četrtina', emoji: '🌗' },
];

/** Naslednje glavne mene (privzeto štiri). */
export function nextQuarters(from, count = 4) {
  const out = [];
  let q = A.SearchMoonQuarter(from);
  for (let i = 0; i < count; i++) {
    out.push({ quarter: q.quarter, time: q.time.date, ...QUARTERS[q.quarter] });
    q = A.NextMoonQuarter(q);
  }
  return out;
}

/** Naslednji perigej in apogej. */
export function nextApsides(from) {
  let a = A.SearchLunarApsis(from);
  const out = {};
  for (let i = 0; i < 2; i++) {
    out[a.kind === 0 ? 'perigee' : 'apogee'] = { time: a.time.date, distanceKm: a.dist_km };
    a = A.NextLunarApsis(a);
  }
  return out;
}
