/**
 * Indeks »Žaganje in priprava drv« – nastavljive HEVRISTIČNE vrednosti.
 * Uteži in pragovi so začetne ocene, NISO znanstveno potrjen model.
 * Indeks ocenjuje izključno vremenske pogoje; ne zagotavlja varnosti pri uporabi motorne žage,
 * podiranju dreves ali drugih gozdarskih opravilih. Luna na to oceno ne vpliva (glej moon-wood.js).
 */
export const FW = {
  windowMinScore: 60,   // najboljše okno: ocena ≥ 60 ...
  windowMinHours: 2,    // ... vsaj 2 uri skupaj, podnevi
  dayMinDaylightH: 6,   // za oceno dneva potrebujemo vsaj toliko dnevnih ur podatkov
  /** Zgornja meja ocene glede na stopnjo kritične omejitve (0–3). Visoka skupna ocena je ne more izničiti. */
  capByLevel: [100, 45, 25, 10],
  weakestLink: 0.35,    // delež najšibkejšega od dejavnikov veter/padavine/temperatura/tla v oceni
  twilightMin: 30,      // svetloba: ±30 min okoli vzhoda/zahoda = polovična

  modes: {
    yard: {
      label: 'Domače dvorišče',
      weights: { wind: 25, precip: 25, temp: 20, ground: 15, light: 10, vis: 5 },
      gustKmh: [54, 72, 90],      // pragovi sunkov za omejitev (kot pri opozorilih, stopnje 1–3)
      capeJkg: [500, 1000],
      groundCapBelow: null,       // razmočenost tal ne omeji ocene
    },
    forest: {
      label: 'Delo v gozdu',
      weights: { wind: 30, precip: 25, temp: 15, ground: 15, light: 10, vis: 5 },
      gustKmh: [40, 54, 72],      // v gozdu padajoče veje/drevesa → strožje
      capeJkg: [300, 700],
      groundCapBelow: 15,         // zelo razmočen teren: strma/spolzka tla → omejitev stopnje 1
    },
  },

  /** Točke kosovno linearnih ocen: [vrednost, ocena 0–100]. */
  curves: {
    gust: [[20, 100], [30, 85], [40, 60], [54, 35], [72, 10], [90, 0]],        // km/h
    wind: [[10, 100], [20, 80], [30, 50], [45, 15], [60, 0]],                  // povprečje, km/h
    precip: [[0, 100], [0.2, 80], [1, 45], [3, 10], [6, 0]],                   // mm/h
    feelCold: [[-12, 5], [-8, 20], [-3, 50], [2, 80], [6, 100]],               // občutena T, °C
    feelHot: [[18, 100], [23, 80], [27, 50], [31, 20], [35, 0]],
    rh: [[65, 100], [80, 75], [92, 35], [100, 10]],                            // %
    soil: [[0.2, 100], [0.3, 65], [0.4, 25], [0.5, 0]],                        // m³/m³ (0–1 cm)
    rainProxy: [[1, 100], [5, 70], [15, 35], [30, 10]],                        // utežena kumulativa, mm
    vis: [[200, 0], [1000, 50], [5000, 100]],                                  // m
  },
  proxyWeights: [1, 0.5, 0.25],  // padavine 0–24 h, 24–48 h, 48–72 h

  /** Pragovi kritičnih omejitev (stopnje 1/2/3). */
  caps: {
    heatC: [32, 35, 38],
    coldFeelC: [-5, -10, -15],
    fwi: [11.2, 21.3, 38],
    iceTempC: [-4, 0.5],
    iceCodes: [56, 57, 66, 67],
    snowCodes: [71, 73, 75, 77, 85, 86],
    thunderCodes: [95, 96, 99],
    boraDirDeg: [0, 80],
    jugoDirDeg: [100, 200],
    /** Opozorila (alerts-engine), ki omejujejo oceno ob stopnji ≥ 2. */
    alertHazards: ['bora', 'jugo', 'thunder', 'ice', 'heat', 'heatLoad', 'cold', 'fire', 'rainIntense', 'fog'],
  },

  levels: [
    { min: 80, label: 'Odlični pogoji', color: '#34d399' },
    { min: 60, label: 'Dobri pogoji', color: '#a3e635' },
    { min: 40, label: 'Omejeni pogoji', color: '#fbbf24' },
    { min: 20, label: 'Slabi pogoji', color: '#fb923c' },
    { min: 0, label: 'Neprimerni pogoji', color: '#fb7185' },
  ],
  labels: {
    wind: 'veter in sunki', precip: 'padavine', temp: 'temperatura in toplotna obremenitev',
    ground: 'vlažnost in razmočenost tal', light: 'dnevna svetloba', vis: 'vidljivost',
  },
};

export const levelFor = (score) => FW.levels.find((l) => score >= l.min) ?? FW.levels[FW.levels.length - 1];
