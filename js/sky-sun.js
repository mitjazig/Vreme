/** Sonce: dnevni podatki, somraki, zlata in modra ura, letni časi, dolžina dneva skozi leto. */
import {
  A, DAY, addDays, riseSet, atAltitude, transit, position, memo, locKey, localDateKey,
} from './sky-core.js';

/** Dogovorjene meje višine Sonca (°). */
export const SUN_LIMITS = { civil: -6, nautical: -12, astronomical: -18, goldenLow: -4, goldenHigh: 6 };
const RISE_ALTITUDE = -0.833; // polmer Sonca + refrakcija ob obzorju

const SUN = A.Body.Sun;

/** Dolžina dneva v minutah (z decimalkami); null le na robu polarnega dne/noči. */
export function dayLength(loc, dateKey) {
  const rise = riseSet(SUN, loc, +1, dateKey);
  const set = riseSet(SUN, loc, -1, dateKey);
  if (rise && set) {
    // če zahod pride pred vzhodom (visoke širine), je dan = 24 h minus noč
    const min = (set - rise) / 60_000;
    return min >= 0 ? min : 1440 + min;
  }
  if (!rise && !set) {
    const noon = transit(SUN, loc, dateKey);
    return noon && noon.altitude > RISE_ALTITUDE ? 1440 : 0;
  }
  return null;
}

const pair = (from, to) => (from && to ? { from, to } : null);

export function sunDay(loc, dateKey) {
  return memo(`sun:${locKey(loc)}:${dateKey}`, () => {
    const at = (dir, alt) => atAltitude(SUN, loc, dir, dateKey, alt);
    const L = SUN_LIMITS;
    const rise = riseSet(SUN, loc, +1, dateKey);
    const set = riseSet(SUN, loc, -1, dateKey);
    const noon = transit(SUN, loc, dateKey);
    const nextRise = riseSet(SUN, loc, +1, addDays(dateKey, 1));
    const length = dayLength(loc, dateKey);
    const prev = dayLength(loc, addDays(dateKey, -1));
    return {
      dateKey,
      rise,
      set,
      noon: noon?.time ?? null,
      noonAltitude: noon?.altitude ?? null,
      riseAzimuth: rise ? position(SUN, loc, rise).azimuth : null,
      setAzimuth: set ? position(SUN, loc, set).azimuth : null,
      dayMinutes: length,
      dayChangeMinutes: length != null && prev != null ? length - prev : null,
      nightMinutes: set && nextRise ? (nextRise - set) / 60_000 : null,
      twilight: {
        civil: { dawn: at(+1, L.civil), dusk: at(-1, L.civil) },
        nautical: { dawn: at(+1, L.nautical), dusk: at(-1, L.nautical) },
        astronomical: { dawn: at(+1, L.astronomical), dusk: at(-1, L.astronomical) },
      },
      golden: {
        morning: pair(at(+1, L.goldenLow), at(+1, L.goldenHigh)),
        evening: pair(at(-1, L.goldenHigh), at(-1, L.goldenLow)),
      },
      blue: {
        morning: pair(at(+1, L.civil), at(+1, L.goldenLow)),
        evening: pair(at(-1, L.goldenLow), at(-1, L.civil)),
      },
    };
  });
}

const SEASONS = [
  ['mar_equinox', 'Pomladansko enakonočje'],
  ['jun_solstice', 'Poletni solsticij'],
  ['sep_equinox', 'Jesensko enakonočje'],
  ['dec_solstice', 'Zimski solsticij'],
];

/** Solsticiji in enakonočja po `from` (kronološko; imena veljajo za severno poloblo). */
export function upcomingSeasons(from, count = 4) {
  const y = from.getUTCFullYear();
  const all = [];
  for (const year of [y, y + 1]) {
    const s = A.Seasons(year);
    for (const [key, name] of SEASONS) {
      all.push({ key, name, type: key.endsWith('solstice') ? 'solstice' : 'equinox', time: s[key].date });
    }
  }
  return all.filter((e) => e.time > from).slice(0, count);
}

/** Dolžina dneva za vsak dan leta. */
export function yearDayLengths(loc, year) {
  return memo(`year:${locKey(loc)}:${year}`, () => {
    const out = [];
    for (let t = Date.UTC(year, 0, 1, 12); new Date(t).getUTCFullYear() === year; t += DAY) {
      const dateKey = localDateKey(t);
      out.push({ dateKey, minutes: dayLength(loc, dateKey) });
    }
    return out;
  });
}
