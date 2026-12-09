/**
 * Lokalna vremenska opozorila IKOPER43 – CENTRALNA KONFIGURACIJA.
 *
 * Vsi pragovi so na enem mestu. Veljajo za točko postaje (Rakitovec, 547 m) in so
 * ZAČETNE vrednosti (merilo: obstoječi pragovi portala + splošna meteorološka praksa);
 * niso prepisani iz uradnih kriterijev ARSO/Meteoalarm in jih je treba pred morebitnim
 * zanašanjem nanje primerjati z njimi. Lastna opozorila NISO uradna opozorila.
 *
 * Stopnje: 0 = brez zaznanega tveganja, 1 = potrebna pozornost,
 *          2 = povečana nevarnost, 3 = visoka nevarnost.
 */
import { GUST_MS } from './weather-thresholds.js';

export const LEVELS = [
  { id: 0, label: 'Brez zaznanega tveganja' },
  { id: 1, label: 'Potrebna pozornost' },
  { id: 2, label: 'Povečana nevarnost' },
  { id: 3, label: 'Visoka nevarnost' },
];

/** Horizont analize in združevanje zaporednih ur v dogodek. */
export const WINDOW_H = 72;
export const MERGE_GAP_H = 2;
/** Po tem času od zadnje osvežitve napovedi so podatki označeni kot zastareli. */
export const STALE_AFTER_MIN = 180;
export const CACHE_MIN = 15;

/** Merilna mesta (koordinate postaje so v forecast.js; morje je točka v Koprskem zalivu). */
export const SEA_POINT = { lat: 45.56, lon: 13.72 };

/** Pragovi: [stopnja 1, stopnja 2, stopnja 3] (>= za nad, <= za pod). */
export const T = {
  /** Burja / jugo – sunki km/h (iste meje kot kartica Burja/jugo: strong/severe/extreme). */
  gustKmh: [GUST_MS.strong * 3.6, GUST_MS.severe * 3.6, GUST_MS.extreme * 3.6],
  /** Burja: smer in najmanjše trajanje */
  boraMinHours: 2,
  jugoMinHours: 2,

  /** Nevihtni potencial */
  capeJkg: [500, 1000, 2000],
  liMax: -2,            // LI mora biti ≤ −2 (če je na voljo)
  cinStrongJkg: 100,    // CIN ≥ 100 J/kg močno zavira konvekcijo → stopnja −1
  shearNoteMs: 12,      // striženje 10 m–850 hPa ≥ 12 m/s se samo omeni

  /** Padavine */
  rainRateMmH: [10, 20, 35],
  rain6hMm: [30, 50, 80],
  rain24hMm: [40, 70, 110],
  rain72hMm: [80, 140, 200],
  rainProlongedMinHours: 6,

  /** Pozeba (sevalna): efektivna temperatura tal pri jasnem in mirnem vremenu */
  frostGroundC: [0, -3, -6],
  frostClearCloudPct: 40,
  frostCalmWindKmh: 10,
  frostClearCalmOffsetC: 2.5,   // tla so ~2–3 K hladnejša od T2m
  frostOtherOffsetC: 0.5,
  frostNightHours: [21, 9],     // lokalni čas: od 21 do 9
  /** Mesec (0 = januar), ko je pozeba kmetijsko relevantna; zunaj sezone velja »nizke temperature«. */
  frostMonths: [2, 3, 4, 9],    // marec–maj, oktober

  /** Poledica */
  iceTempRangeC: [-4, 0.5],
  iceCodes: [56, 57, 66, 67],   // zmrznjeno rosenje/dež → stopnja 3

  /** Temperature */
  heatC: [32, 35, 38],
  heatLoadFeelC: [32, 38, 41],
  tropicalNightC: 20,
  coldFeelC: [-5, -10, -15],

  /** Vidnost (m): manjše je slabše */
  visibilityM: [1000, 500, 200],
  fogMaxDewDepressionC: 1.5,   // megla: T − rosišče ≤ 1,5 °C
  fogMaxWindKmh: 15,
  /** Ocena samo enega modela ne more preseči te stopnje. */
  singleModelMaxLevel: 1,

  /** Požar (FWI): meje razredov iz fwi.js (Visoka, Zelo visoka, Ekstremna) */
  fwi: [11.2, 21.3, 38],

  /** Morje (gladina nad MSL v m; valovi v m) – pogojno, glej minSeaLevelCorrelation */
  seaLevelM: [0.55, 0.8, 1.0],
  waveM: [1.0, 1.5, 2.5],
  minSeaLevelCorrelation: 0.7,

  /** Tlak: sprememba v 3 urah (hPa) */
  pressureFall3hHpa: [-4, -6, -8],
  pressureRise3hHpa: 5,

  /** Neskladje modelov */
  disagreeTempC: 4,
  disagreeGustKmh: 30,
  disagreeGustMinKmh: 40,
  disagreeRain3hMm: 15,
  disagreeHorizonH: 48,
};

/** Ujemanje modelov → negotovost (ne kalibrirana verjetnost). */
export function uncertaintyFor(agree, total) {
  if (total <= 1) return { label: 'visoka', note: 'ocena temelji na enem modelu' };
  if (agree >= total) return { label: 'nizka', note: 'vsi modeli se ujemajo' };
  if (agree * 2 >= total) return { label: 'srednja', note: 'modeli se delno ujemajo' };
  return { label: 'visoka', note: 'večina modelov dogodka ne napoveduje' };
}

/** Opisi nevarnosti: naslov, ikona, geografska veljavnost, nasvet po stopnji, opis izračuna. */
export const HAZARDS = {
  bora: {
    title: 'Burja', icon: '🌬️',
    geo: 'Točka Rakitovec (547 m). Na obali in na izpostavljenih grebenih Krasa so sunki lahko višji.',
    how: 'Smer 0–80° (SV–V) in sunki 10 m nad pragovi; dogodek mora trajati vsaj 2 uri.',
    advice: ['Zavarujte lažje predmete na prostem.', 'Previdnost na odprtih cestah in mostovih, pazite na sunke.', 'Odsvetujemo plovbo in delo na višini.'],
  },
  jugo: {
    title: 'Jugo', icon: '🌊',
    geo: 'Točka Rakitovec (547 m); ob obali je jugo običajno močnejši in spremljajo ga višji valovi.',
    how: 'Smer 100–200° (JV–JZ) in sunki 10 m nad pragovi; vsaj 2 uri.',
    advice: ['Računajte na vlažen veter in povečane valove.', 'Pazite pri plovbi in ob obali.', 'Zavarujte predmete na prostem.'],
  },
  thunder: {
    title: 'Nevihtni potencial', icon: '⛈️',
    geo: 'Točka Rakitovec; nevihte so lokalne, napoved ne določa, kje točno se bodo razvile.',
    how: 'CAPE in LI (labilnost) ter sprožilec (padavine/plohe/koda neurja); CIN zmanjša stopnjo. CAPE sam ni verjetnost nevihte ali toče.',
    advice: ['Spremljajte radar in strele.', 'Ob grmenju poiščite zavetje, ne ostajajte na prostem.', 'Zavarujte predmete na prostem.'],
  },
  rainIntense: {
    title: 'Intenzivne padavine', icon: '🌧️',
    geo: 'Točka Rakitovec; plohe so krajevne, količine se lahko močno razlikujejo na kratke razdalje.',
    how: 'Intenziteta v 1 uri ali količina v 6 urah.',
    advice: ['Previdnost v nižinah, podvozih in ob potokih.', 'Prilagodite vožnjo.', 'Spremljajte radar.'],
  },
  rainProlonged: {
    title: 'Dolgotrajne padavine', icon: '☔',
    geo: 'Točka Rakitovec; kumulativne količine so odvisne tudi od zaledja.',
    how: 'Kumulativna količina v 24 urah ali 72 urah (od zdaj naprej, brez že padlega dežja).',
    advice: ['Možno naraščanje vodotokov in zasičena tla.', 'Spremljajte uradna opozorila.'],
  },
  frost: {
    title: 'Pozeba', icon: '🥶',
    geo: 'Točka Rakitovec (547 m). V kotlinah in dolinah zaledja je pozeba pogosto močnejša kot na obali.',
    how: 'Efektivna temperatura tal (T 2 m manj ~2,5 °C pri jasnem in mirnem vremenu) ponoči in zjutraj, samo v vegetacijski sezoni (marec–maj, oktober).',
    advice: ['Zaščitite občutljive rastline (kritje).', 'Rastline v loncih prenesite v zavetje.'],
  },
  ice: {
    title: 'Poledica', icon: '🧊',
    geo: 'Točka Rakitovec; v senci, na mostovih in višje (Kras) je tveganje večje.',
    how: 'Padavine pri T 2 m med −4 in 0,5 °C; zmrznjen dež/rosenje (koda) = visoka; mokra cesta ob T tal ≤ 0 °C.',
    advice: ['Previdna vožnja, večja razdalja.', 'Pazite na mostove in sence.', 'Pešci: ustrezno obuvalo.'],
  },
  heat: {
    title: 'Visoke temperature', icon: '🌡️',
    geo: 'Točka Rakitovec (547 m); na obali je običajno topleje.',
    how: 'Temperatura zraka 2 m.',
    advice: ['Pijte dovolj tekočine.', 'Izogibajte se naporu opoldne.', 'Pazite na otroke, starejše in živali.'],
  },
  heatLoad: {
    title: 'Toplotna obremenitev', icon: '🥵',
    geo: 'Točka Rakitovec; v mestu in na obali je obremenitev večja.',
    how: 'Občutena temperatura (vlaga, veter) ali tropska noč (T ≥ 20 °C ponoči).',
    advice: ['Hladite se, počivajte v senci.', 'Prezračite prostore ponoči.'],
  },
  cold: {
    title: 'Nizke temperature', icon: '❄️',
    geo: 'Točka Rakitovec (547 m); na Krasu in v kotlinah je lahko precej hladneje.',
    how: 'Občutena temperatura (upoštevan veter).',
    advice: ['Primerna zimska oblačila.', 'Zaščitite cevi in občutljive rastline.', 'Pazite na starejše in živali.'],
  },
  fog: {
    title: 'Megla in zmanjšana vidljivost', icon: '🌫️',
    geo: 'Točka Rakitovec; megla je zelo krajevna (doline, ob morju).',
    how: 'Napovedana vidljivost modela (na voljo samo pri GFS).',
    advice: ['Vozite počasi, prižgite meglenke.', 'Povečajte razdaljo.'],
  },
  fire: {
    title: 'Požarna ogroženost', icon: '🔥',
    geo: 'Točka Rakitovec; Kras in Istra sta zaradi suhe vegetacije in burje občutljiva.',
    how: 'Indeks FWI (kanadski sistem) iz dnevnih vremenskih vhodov; razredi kot na strani Napoved.',
    advice: ['Ne netite ognja v naravi.', 'Pazite na odpadke in cigarete.'],
  },
  tide: {
    title: 'Visoka plima / povišana gladina morja', icon: '🌊',
    geo: 'Koprski zaliv; napoved gladine modela, ne napoved poplavljanja obale.',
    how: 'Napovedana gladina morja nad srednjo; upoštevata se jugo in padec tlaka. Astronomska plima sama ni napoved poplav.',
    advice: ['Možno zalivanje nižjih delov obale in pristanišč.', 'Zavarujte plovila in opremo ob morju.'],
  },
  waves: {
    title: 'Visoki morski valovi', icon: '🌊',
    geo: 'Koprski zaliv; model je grob, ob obali so valovi lahko drugačni.',
    how: 'Napovedana značilna višina valov.',
    advice: ['Odsvetujemo plovbo manjšim plovilom.', 'Previdnost ob obali in na valobranih.'],
  },
  pressure: {
    title: 'Hitra sprememba tlaka', icon: '📉',
    geo: 'Točka Rakitovec; sprememba tlaka je širšega obsega.',
    how: 'Sprememba tlaka na srednji morski gladini v 3 urah; sama po sebi največ »potrebna pozornost«.',
    advice: ['Pogosto spremlja fronto; spremljajte veter in padavine.'],
  },
  disagree: {
    title: 'Neskladje modelov', icon: '🎲',
    geo: 'Točka Rakitovec.',
    how: 'Razlika med ECMWF, ICON in GFS v temperaturi, sunkih ali padavinah v naslednjih 48 urah.',
    advice: ['Napoved je negotova; večkrat preverite posodobitve.'],
  },
};
