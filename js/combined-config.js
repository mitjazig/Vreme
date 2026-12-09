/**
 * Kombinirana lokalna napoved IKOPER43 – nastavitve (faza 6A: samo temperatura, enostavno povprečje).
 * Pragovi soglasja so začetne vrednosti za vsak parameter posebej (ne kalibrirani).
 */
export const COMBINED = {
  stale_after_min: 180,
  /** Dan štejemo za pokritega, če ima model vsaj ta delež veljavnih ur. */
  dayCoverage: 0.8,
  hoursBack: 24,
  hoursAhead: 72,
  days: 7,
  /** Razpon med modeli (°C) → kategorija soglasja; zgornje meje: visoko, zmerno, majhno; nad zadnjo = veliko neskladje. */
  agreement: {
    temp: { unit: '°C', limits: [1.5, 3, 5] },
  },
  categories: ['Visoko soglasje', 'Zmerno soglasje', 'Majhno soglasje', 'Veliko neskladje'],
  models: [
    { short: 'ECMWF', name: 'ECMWF IFS', color: '#a78bfa' },
    { short: 'ICON', name: 'DWD ICON', color: '#34d399' },
    { short: 'GFS', name: 'NOAA GFS', color: '#38bdf8' },
  ],
};
