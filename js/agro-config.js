/**
 * Agrometeorologija (faza 9A) – nastavitve.
 * Pragov za rastline tukaj NI: vsak prag se doda šele, ko ima naveden vir (FAO-56, UC IPM, KIS, ARSO).
 * Podatki o tleh so modelska ocena za mrežno točko, ne meritev na parceli.
 */
export const AGRO = {
  periodsDays: [1, 7, 14, 30, 90],
  /** Dan z manj padavin od tega štejemo v sušno obdobje (mm/dan). */
  dryDayMm: 1,
  /** Obdobje štejemo za pokrito, če je vsaj ta delež dni z vrednostjo. */
  minCoverage: 0.8,
  /** Dan z meritvami padavin velja za popoln pri vsaj toliko urnih zapisih. */
  stationMinReadings: 18,
  staleAfterMin: 180,
  gddBases: [0, 5, 10],
  gddDefaultBase: 10,
  /** Standardne klimatološke definicije dni (ARSO/WMO). */
  hotDayTmax: 30,
  frostDayTmin: 0,
  /** Globine tal v Open-Meteo (cm za temperaturo; plasti za vlažnost). */
  soilTemp: [
    { key: 'soil_temperature_0cm', label: '0 cm (površina)' },
    { key: 'soil_temperature_6cm', label: '6 cm' },
    { key: 'soil_temperature_18cm', label: '18 cm' },
    { key: 'soil_temperature_54cm', label: '54 cm' },
  ],
  soilMoisture: [
    { key: 'soil_moisture_0_to_1cm', label: '0–1 cm' },
    { key: 'soil_moisture_1_to_3cm', label: '1–3 cm' },
    { key: 'soil_moisture_3_to_9cm', label: '3–9 cm' },
    { key: 'soil_moisture_9_to_27cm', label: '9–27 cm' },
    { key: 'soil_moisture_27_to_81cm', label: '27–81 cm' },
  ],
  sources: {
    station: { label: 'meritev postaje', cls: 'station' },
    model: { label: 'model', cls: 'model' },
    reanalysis: { label: 'reanaliza ERA5', cls: 'reanalysis' },
    calc: { label: 'izračun', cls: 'calc' },
  },
};
