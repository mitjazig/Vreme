# Žaganje in priprava drv (kartica v »Za gušt«)

Dva ločena kazalnika. **Luna ne vpliva na vremensko oceno in ne preglasi opozoril.**

## 1. Meteorološka primernost (0–100) – `js/firewood*.js`
Samo vreme; ne zagotavlja varnosti pri delu z motorno žago, podiranju dreves ali gozdarskih opravilih.
Uteži in pragovi so nastavljive **hevristične** vrednosti (`js/firewood-config.js`), ne znanstveno potrjen model.

| Dejavnik | Utež (dvorišče / gozd) | Vhod |
|---|---|---|
| Veter in sunki | 25 / 30 | povprečje, sunki (60 % sunki) |
| Padavine | 25 / 25 | mm/h, naslednje 3 ure, sneg |
| Temperatura in toplotna obremenitev | 20 / 15 | občutena temperatura |
| Vlažnost in razmočenost tal | 15 / 15 | vlažnost tal 0–1 cm (če je), sicer približek iz padavin 24/48/72 h (jasno označen); relativna vlažnost |
| Dnevna svetloba | 10 / 10 | sončni vzhod/zahod (astro.js), ±30 min = pol |
| Vidljivost | 5 / 5 | model |

Ocena = utežena vsota, 35 % pa ima najšibkejši člen (veter/padavine/temperatura/tla), da en slab dejavnik (npr. dež) ne izgine v povprečju.

**Kritične omejitve** (zgornja meja ocene 45 / 25 / 10 za stopnje 1/2/3; visoka vsota jih ne izniči): sunki vetra (dvorišče 54/72/90 km/h, gozd 40/54/72; burja = smer 0–80°, jugo 100–200°), nevihta/nevihtni potencial (CAPE), poledica in sneg, vročina (32/35/38 °C), huda zima (občutena −5/−10/−15 °C), požarna ogroženost (FWI 11,2/21,3/38 – ni uradna prepoved), aktivna lokalna opozorila stopnje ≥ 2 (`alerts-engine`), pri gozdu še zelo razmočen teren.

Izhodi: trenutna ocena, dnevna ocena (povprečje dnevnih ur), 72 urnih ocen, najboljše neprekinjeno okno (≥ 60, ≥ 2 h, polna svetloba), najboljši dan v 7 dneh, glavni omejevalni dejavnik, samodejni povzetek. Podatki: Open-Meteo (ECMWF, ICON, GFS; združeni: sunki/CAPE največ, vidljivost najmanj, padavine povprečje, ostalo mediana). Samo v pomnilniku, brez ključa.

Omejitve: točka Rakitovec (547 m); kritična opozorila segajo 72 h, za dneve 4–7 veljajo le urni pragovi in FWI; vlažnost tal je površinska (0–1 cm) in na Krasu zgolj okvirna.

## 2. Lunin koledar (ljudsko izročilo) – `js/moon-wood.js`
Uporablja obstoječi `astro.js → moonPhase`. Izbrano izročilo: **slovensko, po N. Torelli, Les, 2005** ([dlib.si](https://dlib.si/stream/URN:NBN:SI:DOC-9QFXYR3L/4d211c51-6b53-4ce8-b0db-c0d4f21fb241/PDF)), ob [UL repozitoriju](https://repozitorij.uni-lj.si/IzpisGradiva.php?id=193).
Iz vira povzeto (nič več):
- kurjava: pojemajoča Luna (tradicionalno okoli zimskega solsticija) → **ugodno**; zadnja dva dneva pojemanja posebej;
- gradnja/pohištvo: prvih osem dni po decembrskem mlaju (in zadnja dva dneva pojemanja) → **ugodno**;
- rastoča Luna: vir pravila ne podaja → **nevtralno** (ne »neugodno«);
- cepljenje, spravilo, naravno sušenje: **izročilo ne podaja pravila**; znamenja zodiaka niso uporabljena (viri se razlikujejo).

Znanost: raziskave (TU Dresden, Göttingen, LfL Bayern) učinka niso potrdile; edino nasprotno poročilo je intervju z E. Zürcherjem, ne recenziran članek. Vpliv na kakovost, trajnost in sušenje lesa ni zanesljivo znanstveno potrjen.
Slovenskih virov nisem prebral v celoti (samo izvlečki iskanja); pravila je treba pred zanašanjem preveriti z izvirnikom.

Prikaz: mena, ikona, osvetljenost, rastoča/pojemajoča, starost, naslednji mlaj in polna luna, tradicionalna primernost danes, naslednje ugodno obdobje, 30-dnevni koledar, kombiniran 7-dnevni prikaz (★ = vreme ≥ 60 brez kritične omejitve **in** ugodna Luna).

## Testi
`node tests/firewood.test.mjs` (ideal, burja/poledica/vročina/nevihta/FWI/opozorilo kot omejitve, gozd vs dvorišče, razmočenost, okna, manjkajoči podatki, lunin koledar, kombinirani prikaz, neodvisnost vremena od Lune).
