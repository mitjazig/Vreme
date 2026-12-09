# Lokalna vremenska opozorila IKOPER43

Informativna opozorila, izračunana **v brskalniku** iz javnih napovedi (Open-Meteo). **Niso** uradna opozorila ARSO ali Meteoalarm.
Uradna opozorila imajo prednost; v aplikaciji jih ni mogoče prikazati, ker ARSO in Meteoalarm feeda ne dovoljujeta branja iz brskalnika (ni `Access-Control-Allow-Origin`). Prikazana je povezava na uradno stran.

## Arhitektura (`js/`)
| Datoteka | Naloga |
|---|---|
| `alerts-config.js` | **Vsi pragovi**, stopnje, opisi nevarnosti, nasveti. Edino mesto za prilagajanje. |
| `alerts-engine.js` | Čiste funkcije: detektorji, združevanje v dogodke, ujemanje modelov, besedila. Brez DOM/omrežja. |
| `alerts-data.js` | Pridobivanje podatkov (1× napoved 3 modelov, 1× morje, FWI), predpomnilnik v pomnilniku (15 min), skupen Promise. |
| `alerts-ui.js` | Domača stran (največ 3 dogodki ali diskretna vrstica) in podrobnosti (časovnica 72 h, razširljivi dogodki). |
| `forecast.js` | `fetchAlertForecast`, `fetchAlertMarine`. |
| `outlook.js`, `weather-summary.js`, `app.js` | Vključitev v »Vreme na kratko« in »Kaj je danes pomembno?«. |

Opozorila se izračunajo ob nalaganju in ob vsaki osvežitvi; viri se ponovno prenesejo največ vsakih 15 min. Nič se ne shranjuje trajno.

## Metodologija
1. **Detektor** za vsako uro in vsak model vrne stopnjo 0–3 ali `null` (ni mogoče oceniti).
2. **Konsenz po urah:** zgornja mediana stopenj modelov ECMWF IFS, DWD ICON, NOAA GFS (pri sodem številu višja – ne podcenjujemo).
3. **Dogodek:** zaporedne ure iste vrste (vrzel do 2 uri, pri dolgotrajnih padavinah do 6 ur) se združijo; velja najvišja stopnja, vrh je ura največje vrednosti (pri enakih vrednostih sredina).
4. **Ujemanje modelov:** isti detektor na vsakem modelu; »N od M modelov«. Negotovost: vsi = nizka, vsaj polovica = srednja, sicer visoka. **To ni kalibrirana verjetnost.**
5. **Enomodelna ocena** (npr. vidljivost samo pri GFS) je omejena na stopnjo 1 in ima visoko negotovost.
6. **Manjkajoč podatek ≠ brez nevarnosti.** Nevarnost brez podatkov je označena »ni podatkov«. Pri nedostopnem viru se prikaže sporočilo, ne številke.
7. **Čas:** vse v UTC, prikaz v Europe/Ljubljana (prehod zimski/poletni čas obravnavan, testirano).

## Stopnje
Brez zaznanega tveganja · Potrebna pozornost · Povečana nevarnost · Visoka nevarnost.

## Pragovi (začetni – niso uradni kriteriji ARSO/Meteoalarm)
| Nevarnost | Vhodi | 1 / 2 / 3 |
|---|---|---|
| Burja | smer 0–80°, sunki, ≥ 2 h | 54 / 72 / 90 km/h (kot kartica Burja/jugo) |
| Jugo | smer 100–200°, sunki, ≥ 2 h | 54 / 72 / 90 km/h |
| Nevihtni potencial | CAPE, LI, sprožilec, CIN, striženje 10 m–850 hPa | CAPE 500 / 1000 / 2000 J/kg; LI ≤ −2; brez sprožilca največ 1; CIN ≥ 100 zniža; koda 96/99 poveča. Ni odstotkov; CAPE ni verjetnost nevihte/toče. |
| Intenzivne padavine | mm/h, 6 h | 10 / 20 / 35 mm/h; 30 / 50 / 80 mm v 6 h (samo ure z dežjem) |
| Dolgotrajne padavine | kumulativa od zdaj | 24 h: 40 / 70 / 110; 72 h: 80 / 140 / 200 mm |
| Pozeba | T, oblačnost, veter, ura | ocena tal (T − 2,5 °C pri jasnem in mirnem) ≤ 0 / −3 / −6 °C; 21–9 h; samo marec–maj in oktober |
| Poledica | T, padavine, T tal, koda | padavine pri −4…0,5 °C = 2; zmrznjen dež/rosenje = 3; mokra cesta ob zmrzovanju = 1 |
| Visoke temperature | T | 32 / 35 / 38 °C |
| Toplotna obremenitev | občutena T, tropska noč | 32 / 38 / 41 °C; tropska noč ≥ 20 °C = 1 |
| Nizke temperature | občutena T | ≤ −5 / −10 / −15 °C |
| Megla | vidljivost, T − rosišče ≤ 1,5, veter ≤ 15 | ≤ 1000 / 500 / 200 m (samo GFS) |
| Požar | FWI | 11,2 / 21,3 / 38 (dnevni indeks) |
| Valovi | višina | 1,0 / 1,5 / 2,5 m |
| Visoka plima | gladina morja modela | 0,55 / 0,8 / 1,0 m – **izklopljena**, če korelacija z astronomsko plimo < 0,7 |
| Hitra sprememba tlaka | Δ3 h | padec 4 / 6 / 8 hPa; porast ≥ 5 = 1; brez krepitve vetra največ 1 |
| Neskladje modelov | ΔT ≥ 4 °C, Δsunkov ≥ 30 km/h, Δpadavin (3 h) ≥ 15 mm | samo informativno (stopnja 1), 48 h |

## Omejitve
- Točka je Rakitovec (547 m, mrežna točka modelov). Razlike obala/Kras/zaledje so zato okvirne.
- Podatki po modelih se razlikujejo: CIN samo GFS in ICON; vidljivost samo GFS; temperatura tal samo ECMWF in ICON.
- Gladina morja modela se (od preizkusa) ne ujema dovolj z astronomsko plimo (r ≈ 0,6), zato opozorilo za visoko plimo ni aktivno. Astronomska plima ni napoved poplavljanja obale.
- Pragovi so začetne vrednosti; pred zanašanjem jih je treba preveriti z uradnimi kriteriji.

## Testiranje
`node tests/alerts.test.mjs` – sintetični scenariji (ne gredo v objavo): običajno vreme, burja/jugo, padavine, nevihte (CIN, sprožilec), pozeba (sezona), več nevarnosti, manjkajoči podatki, nedostopen API, zastareli podatki, čez polnoč, prehod DST (25. 10. 2026, 28. 3. 2027), združevanje z vrzelmi, gladina morja, neskladje modelov, FWI.
`node tests/verification.test.mjs` – statistika natančnosti modelov.
