/**
 * Koeficienti kulture Kc za ETc = Kc · ET₀ (FAO-56, enačba 58).
 * Vir: Allen, Pereira, Raes, Smith (1998), FAO Irrigation and Drainage Paper 56, Tab. 12
 * (https://www.fao.org/4/x0490e/x0490e0b.htm). Vrednosti veljajo za nestresirane, dobro oskrbovane posevke
 * v subhumidnem podnebju (RHmin ≈ 45 %, veter 2 m/s); za sušnejše ali vetrovnejše razmere (burja!) so lahko višje.
 * Kc ini za zelenjavo je vrednost skupine v tabeli. Kultura, ki je v tabeli ni, NI vključena (npr. smokva).
 */
export const KC_SOURCE = 'FAO-56, Tab. 12 (Allen idr. 1998)';

export const STAGES = [
  { id: 'ini', label: 'Začetna faza', note: 'po setvi/sajenju ali ob olistanju, pretežno gola tla' },
  { id: 'mid', label: 'Srednja faza', note: 'polna razvitost, cvetenje in plodenje' },
  { id: 'end', label: 'Pozna faza', note: 'zorenje in staranje do spravila' },
];

export const CROPS = [
  { id: 'tomato', label: 'Paradižnik', kc: { ini: 0.6, mid: 1.15, end: 0.8 }, note: 'Kc end 0,70–0,90 po viru (povprečje 0,80)' },
  { id: 'pepper', label: 'Paprika', kc: { ini: 0.6, mid: 1.05, end: 0.9 } },
  { id: 'cucumber', label: 'Kumare (sveže)', kc: { ini: 0.6, mid: 1.0, end: 0.75 } },
  { id: 'zucchini', label: 'Bučke', kc: { ini: 0.5, mid: 0.95, end: 0.75 } },
  { id: 'potato', label: 'Krompir', kc: { ini: 0.5, mid: 1.15, end: 0.75 } },
  { id: 'lettuce', label: 'Solata', kc: { ini: 0.7, mid: 1.0, end: 0.95 } },
  { id: 'onion', label: 'Čebula (suha)', kc: { ini: 0.7, mid: 1.05, end: 0.75 } },
  { id: 'garlic', label: 'Česen', kc: { ini: 0.7, mid: 1.0, end: 0.7 } },
  { id: 'bean', label: 'Fižol (stročji)', kc: { ini: 0.5, mid: 1.05, end: 0.9 } },
  { id: 'pea', label: 'Grah (svež)', kc: { ini: 0.5, mid: 1.15, end: 1.1 } },
  { id: 'strawberry', label: 'Jagode', kc: { ini: 0.4, mid: 0.85, end: 0.75 } },
  { id: 'olive', label: 'Oljka', kc: { ini: 0.65, mid: 0.7, end: 0.7 }, note: 'pokritost tal s krošnjami 40–60 %' },
  { id: 'vine', label: 'Vinska trta', kc: { ini: 0.3, mid: 0.7, end: 0.45 } },
  { id: 'apple', label: 'Jablana, češnja, hruška', kc: { ini: 0.45, mid: 0.95, end: 0.7 }, note: 'brez talne vegetacije, območje s pozebo' },
  { id: 'stone', label: 'Breskev, marelica', kc: { ini: 0.45, mid: 0.9, end: 0.65 }, note: 'brez talne vegetacije, območje s pozebo' },
];

/** Kulture, ki jih v viru ni; prikažemo jih kot »ni podatka«, Kc ne ugibamo. */
export const CROPS_NO_SOURCE = [{ id: 'fig', label: 'Smokva' }];
