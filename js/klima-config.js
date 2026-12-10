/** Klimatološki observatorij (faza 10A) – nastavitve in viri. */
export const KLIMA = {
  locations: {
    rakitovec: { label: 'Rakitovec (IKOPER43)', lat: 45.469639, lon: 13.971358, elevation: 547 },
    koper: { label: 'Koper', lat: 45.543, lon: 13.7135, elevation: 56 },
  },
  defaultLocation: 'rakitovec',
  periods: [[1991, 2020], [1981, 2010], [1971, 2000], [1961, 1990]],
  defaultPeriod: [1991, 2020],
  firstYear: 1940,
  minCustomYears: 10,
  /** Mesečna vrednost ni izračunana pri ≥ 11 manjkajočih dneh ali ≥ 5 zaporednih (smernice WMO). */
  maxMissingPerMonth: 10,
  maxConsecutiveMissing: 4,
  /** Normala zahteva vsaj ta delež referenčnih let z veljavno vrednostjo (izbira portala). */
  minRefShare: 0.8,
  wetDayMm: 1,
  /** Dnevna normala: povprečje koledarskega dne ± toliko dni čez referenčna leta. */
  dayNormalHalfWindow: 5,
};

/**
 * ARSO, postaja Koper (45,543° N, 13,7135° E, 56 m), povprečja 1991–2020, homogenizirani in dopolnjeni nizi.
 * Ročni prepis (10. 12. 2026) iz uradne preglednice. Indeks 0–11 = jan–dec, `year` = letna vrednost.
 */
export const ARSO_KOPER = {
  url: 'https://meteo.arso.gov.si/uploads/probase/www/climate/table/sl/by_location/statistike_1950_2020/normale-360-Koper.html',
  period: [1991, 2020],
  rows: [
    { id: 'tmean', label: 'Povprečna temperatura', unit: '°C', months: [5.9, 6.5, 9.9, 13.8, 18.4, 22.7, 24.8, 24.6, 19.9, 15.4, 11.0, 7.1], year: 15.0 },
    { id: 'tmax', label: 'Povprečna najvišja dnevna', unit: '°C', months: [9.2, 10.3, 14.2, 18.4, 23.1, 27.3, 29.7, 29.8, 25.0, 20.0, 14.8, 10.4], year: 19.3 },
    { id: 'tmin', label: 'Povprečna najnižja dnevna', unit: '°C', months: [3.3, 3.6, 6.6, 10.1, 14.2, 18.1, 20.0, 20.2, 16.3, 12.3, 8.4, 4.4], year: 11.5 },
    { id: 'precip', label: 'Padavine', unit: 'mm', months: [51, 58, 54, 63, 82, 91, 72, 71, 124, 121, 118, 84], year: 988 },
    { id: 'hot', label: 'Vroči dnevi (Tmax ≥ 30 °C)', unit: 'dni', months: [0, 0, 0, 0, 1, 7, 14, 15, 2, 0, 0, 0], year: 39 },
    { id: 'tropical', label: 'Tropske noči (Tmin ≥ 20 °C)', unit: 'dni', months: [0, 0, 0, 0, 0.5, 8, 17, 17, 3, 0.1, 0, 0], year: 45 },
    { id: 'frost', label: 'Hladni dnevi (Tmin < 0 °C)', unit: 'dni', months: [4, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0.1, 2], year: 10 },
  ],
};

/** Nedeljivi presledki med številom in enoto ter v datumih, da se v ozkih preglednicah ne prelomijo. */
export const nb = (html) => String(html)
  .replace(/(\d) (°C|mm|%|dni|m\/s|km\/h|hPa)/g, '$1 $2')
  .replace(/(\d{1,2}\.) (\d{1,2}\.) (\d{4})/g, '$1 $2 $3');
