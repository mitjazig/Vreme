/**
 * Lunin koledar za sečnjo in pripravo lesa – LJUDSKO IZROČILO, ne znanost.
 * Uporablja obstoječi astronomski modul (astro.js → moonPhase). Ne vpliva na meteorološko oceno.
 *
 * Izbrano izročilo (edina uporabljena tradicija): slovensko izročilo, kot ga povzema
 *   N. Torelli, »Les«, 2005 (Gozdarski inštitut Slovenije) – dlib.si.
 * Iz vira smo povzeli samo to, kar navaja:
 *   • les za kurjavo se seka v pojemajoči Luni (tradicionalno okoli zimskega solsticija);
 *   • les naj ne bi trohnel, če je posekan v zadnjih dveh dneh pojemanja;
 *   • les za orodje in pohištvo/gradnjo: prvih osem dni po decembrskem mlaju.
 * Za rastočo Luno vir pravila ne podaja → »nevtralno« (NE »neugodno«). Za cepljenje, spravilo in naravno
 * sušenje vir pravil ne vsebuje → »izročilo ne podaja pravila«. Znamenja zodiaka niso uporabljena
 * (viri se razlikujejo). Znanstvene raziskave (TU Dresden, Göttingen, LfL Bayern) učinka niso potrdile.
 */
import { moonPhase } from './astro.js';
import { localDateKey, localMonth0, zonedMs } from './alerts-engine.js';

const SYN = 29.530_588_67;
const WANING_START = SYN / 2;      // faza ≥ polovica sinodičnega meseca = pojemajoča Luna
const LAST_DAYS = 2;
const CONSTRUCTION_DAYS = 8;
const DAY = 86_400_000;

export const TRADITION = {
  id: 'torelli-les-2005',
  name: 'Slovensko izročilo (Torelli, Les, 2005)',
  sources: [
    { label: 'N. Torelli, Les, 2005 (dlib.si)', url: 'https://dlib.si/stream/URN:NBN:SI:DOC-9QFXYR3L/4d211c51-6b53-4ce8-b0db-c0d4f21fb241/PDF' },
    { label: 'Univerza v Ljubljani – izročilo o času sečnje', url: 'https://repozitorij.uni-lj.si/IzpisGradiva.php?id=193' },
  ],
  science: [
    { label: 'TU Dresden – Mondholz', url: 'https://tu-dresden.de/bu/umwelt/forst/institut-fuer-forstnutzung-und-forsttechnik/fn/forschung/forschungsprojekte/mondholz' },
    { label: 'LfL Bayern – Mondphasenholz', url: 'https://lfl.bayern.de/mam/cms04/wissenstransfer/dateien/a64_mondphasenholz.pdf' },
  ],
  disclaimer: 'Lunina priporočila temeljijo na ljudskem izročilu. Njihov vpliv na kakovost, trajnost in sušenje lesa ni zanesljivo znanstveno potrjen; raziskave ga niso potrdile.',
};

export const NO_RULE = 'izročilo ne podaja pravila';
export const USES = [
  { id: 'fellFirewood', label: 'Sečnja dreves za kurjavo' },
  { id: 'fellBuilding', label: 'Sečnja lesa za gradnjo' },
  { id: 'splitting', label: 'Priprava in cepljenje drv' },
  { id: 'hauling', label: 'Spravilo lesa' },
  { id: 'seasoning', label: 'Naravno sušenje drv' },
];

/** Lunina mena in osnovni podatki za datum. */
export function moonInfo(date) {
  const m = moonPhase(date);
  return {
    name: m.name, emoji: m.emoji, illum: m.illum, age: +m.phase.toFixed(1),
    waxing: m.phase < WANING_START, nextNew: m.nextNew, nextFull: m.nextFull,
    phase: m.phase,
  };
}

/** Tradicionalna ocena enega dne (opoldne po lokalnem času). */
export function woodRating(date) {
  const m = moonInfo(date);
  const lastDays = !m.waxing && m.phase >= SYN - LAST_DAYS;
  const newMoonMs = date.getTime() - m.phase * DAY;
  const decNew = localMonth0(newMoonMs) === 11;
  const buildingOk = decNew && m.phase <= CONSTRUCTION_DAYS;
  const fellFirewood = !m.waxing
    ? { rating: 'ugodno', note: lastDays ? 'pojemajoča Luna, zadnja dva dneva pojemanja (les naj ne bi trohnel)' : 'pojemajoča Luna' }
    : { rating: 'nevtralno', note: 'rastoča Luna: izročilo (v uporabljenem viru) ne podaja pravila' };
  const fellBuilding = buildingOk
    ? { rating: 'ugodno', note: 'prvih osem dni po decembrskem mlaju' }
    : lastDays
      ? { rating: 'ugodno', note: 'zadnja dva dneva pojemanja' }
      : { rating: 'nevtralno', note: 'zunaj obdobja, ki ga izročilo navaja' };
  const none = { rating: null, note: NO_RULE };
  return { moon: m, uses: { fellFirewood, fellBuilding, splitting: none, hauling: none, seasoning: none }, lastDays, buildingOk };
}

/** Koledar za `days` dni od `from` (Date); vsak dan ocenjen ob 12:00 lokalnega časa. */
export function moonCalendar(from = new Date(), days = 30) {
  const startKey = localDateKey(from.getTime());
  const out = [];
  for (let i = 0; i < days; i++) {
    const noon = new Date(zonedMs(startKey, 12) + i * DAY);
    const r = woodRating(noon);
    out.push({ dateKey: localDateKey(noon.getTime()), date: noon, ...r });
  }
  return out;
}

/** Naslednje (ali trenutno) zaporedje tradicionalno ugodnih dni za sečnjo kurjave. */
export function nextFavourable(cal) {
  const i0 = cal.findIndex((d) => d.uses.fellFirewood.rating === 'ugodno');
  if (i0 < 0) return null;
  let i1 = i0;
  while (i1 + 1 < cal.length && cal[i1 + 1].uses.fellFirewood.rating === 'ugodno') i1++;
  return { from: cal[i0], to: cal[i1], active: i0 === 0 };
}

/** Prikaz trenutne mene + tradicionalna primernost danes. */
export function currentMoon(now = new Date()) {
  const noonToday = new Date(zonedMs(localDateKey(now.getTime()), 12));
  const r = woodRating(noonToday);
  const live = moonInfo(now); // trenutna osvetljenost/starost
  return { ...r, moon: { ...r.moon, illum: live.illum, age: live.age, emoji: live.emoji, name: live.name, waxing: live.waxing } };
}

/**
 * Kombiniran koledar: dan je »priporočen«, če je vreme dobro (ocena ≥ minScore, brez kritične omejitve)
 * IN je Luna po izročilu ugodna za sečnjo kurjave. Luna nikoli ne popravi vremenske ocene.
 */
export function combineCalendar(weatherDaily, moonCal, minScore = 60) {
  const moonBy = new Map(moonCal.map((d) => [d.dateKey, d]));
  return weatherDaily.map((w) => {
    const m = moonBy.get(w.dateKey);
    const weatherOk = w.score >= minScore && !w.critical;
    const moonOk = m?.uses.fellFirewood.rating === 'ugodno';
    return { dateKey: w.dateKey, weather: w, moon: m ?? null, weatherOk, moonOk, both: weatherOk && moonOk };
  });
}
