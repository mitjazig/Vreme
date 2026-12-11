/** Nastavitve verifikacije modelov (glej docs/VERIFIKACIJA.md). */

/**
 * kind: hourly (urne vrednosti) | direction (krožna statistika) | dailyExtreme | dailyRain | rainEvent
 * field: polje meritve in napovedi · tolerances: meje za delež zadetkov · tie: manjša razlika = izenačeno
 */
export const PARAMS = {
  temp: { label: 'Temperatura', unit: '°C', kind: 'hourly', field: 'temp', tolerances: [1, 2], tie: 0.05 },
  tmax: { label: 'Najvišja dnevna temperatura', unit: '°C', kind: 'dailyExtreme', field: 'temp', agg: 'max', tolerances: [1, 2], tie: 0.05 },
  tmin: { label: 'Najnižja dnevna temperatura', unit: '°C', kind: 'dailyExtreme', field: 'temp', agg: 'min', tolerances: [1, 2], tie: 0.05 },
  rh: { label: 'Relativna vlažnost', unit: '%', kind: 'hourly', field: 'rh', tolerances: [5, 10], tie: 0.5 },
  pmsl: { label: 'Zračni tlak', unit: 'hPa', kind: 'hourly', field: 'pmsl', tolerances: [1, 2], tie: 0.1,
    note: 'Tlak postaje je v primerjavi z vsemi modeli približno 7 hPa nižji (jesen 2026), verjetno zaradi umeritve senzorja. Napaka zato ne meri kakovosti modelov.' },
  wind: { label: 'Hitrost vetra', unit: 'm/s', kind: 'hourly', field: 'wind', tolerances: [1.5, 3], tie: 0.1, sheltered: true },
  gust: { label: 'Sunki vetra', unit: 'm/s', kind: 'hourly', field: 'gust', tolerances: [1.5, 3], tie: 0.1, sheltered: true },
  dir: { label: 'Smer vetra', unit: '°', kind: 'direction', field: 'dir', tolerances: [45], tie: 3, minWind: 1, sheltered: true },
  rain: { label: 'Dnevna količina padavin', unit: 'mm', kind: 'dailyRain', field: 'precip', tolerances: [1, 5], tie: 0.1 },
  rainEvent: { label: 'Pojav padavin', unit: '', kind: 'rainEvent', field: 'precip', threshold: 1, tie: 0.02 },
};

/**
 * Horizonti. Lasten arhiv: from < (veljavnost − pridobitev) ≤ to (ure).
 * Open-Meteo Previous Runs: prevDay = pripona `_previous_dayN` (0 = brez pripone, zadnji zagon).
 */
export const HORIZONS = [
  { id: 'h24', label: '0–24 h', from: 0, to: 24, prevDay: 0 },
  { id: 'h48', label: '24–48 h', from: 24, to: 48, prevDay: 1 },
  { id: 'h72', label: '48–72 h', from: 48, to: 72, prevDay: 2 },
  { id: 'd5', label: '3–5 dni', from: 72, to: 120, prevDay: 4 },
  { id: 'd7', label: '5–7 dni', from: 120, to: 168, prevDay: 6 },
];

/** ključ parametra → spremenljivka Open-Meteo */
export const API_VARS = {
  temp: 'temperature_2m', rh: 'relative_humidity_2m', pmsl: 'pressure_msl', wind: 'wind_speed_10m',
  gust: 'wind_gusts_10m', dir: 'wind_direction_10m', precip: 'precipitation',
};

/** Pogoji za razglasitev najboljšega modela. */
export const LIMITS = {
  minHours: 24,
  minDays: 14,
  minCoverage: 0.7,
  /** pri pojavu padavin: najmanj toliko dni z izmerjenimi padavinami */
  minEvents: 10,
  /** dan velja, če ima vsaj ta delež ur */
  dayCoverage: 0.8,
};

/** Viri podatkov strani verifikacije. */
export const DATA = {
  lat: 45.469639, // IKOPER43, kot v js/forecast.js
  lon: 13.971358,
  /** prvi dan, za katerega ima Previous Runs vse tri modele */
  firstDay: '2024-03-01',
  archiveBase: 'https://raw.githubusercontent.com/mitjazig/Vreme/forecast-archive/',
  maxSnapshots: 200,
  models: [
    { id: 'ecmwf_ifs025', name: 'ECMWF', color: '#a78bfa' },
    { id: 'icon_seamless', name: 'ICON', color: '#34d399' },
    { id: 'gfs_seamless', name: 'GFS', color: '#38bdf8' },
  ],
};

export const PERIODS = [
  { id: '7', days: 7, label: '7 dni', text: 'V zadnjih 7 dneh' },
  { id: '30', days: 30, label: '30 dni', text: 'V zadnjih 30 dneh' },
  { id: '90', days: 90, label: '90 dni', text: 'V zadnjih 90 dneh' },
  { id: '365', days: 365, label: '365 dni', text: 'V zadnjih 365 dneh' },
  { id: 'all', days: null, label: 'Vse', text: 'V celotnem obdobju od marca 2024' },
];
