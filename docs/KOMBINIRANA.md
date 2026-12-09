# Kombinirana lokalna napoved IKOPER43

**Stanje: faza 6A – eksperimentalno.** Samo temperatura, enostavno povprečje razpoložljivih modelov. Uteži iz zgodovinske uspešnosti (6B), lokalna korekcija po meritvah (6B), verifikacija (6C) in veter/padavine (6D) še niso narejeni; natančnost kombinirane napovedi **ni preverjena** in ni trditve, da je boljša od posameznih modelov.

## Izračun
- **Urno:** aritmetično povprečje ECMWF IFS, DWD ICON, NOAA GFS (Open-Meteo, `temperature_2m`, UTC). Manjkajoč model izpade; en sam model **ni** označen kot kombinacija.
- **Dnevno (7 dni, lokalni dan Europe/Ljubljana):** ekstremi vsakega modela, nato povprečje ekstremov; model šteje ob ≥ 80 % veljavnih ur dneva (dnevi z 23/25 urami pravilni). Prikazan je tudi razpon najvišje temperature med modeli.
- **Razpon** = najnižja/najvišja vrednost modelov – ni interval zaupanja. **Soglasje** (razpon ≤ 1,5 / 3 / 5 °C → visoko / zmerno / majhno / veliko neskladje) so začetni pragovi za temperaturo (`combined-config.js`), niso verjetnost.
- **Uteži:** enake (100/n %), jasno označene kot nekalibrirane.
- **Višina:** API že prilagodi napoved višini (547 m); dodatne višinske korekcije ni.
- **Horizonti:** ICON običajno do ~7 dni; pri daljših napovedih sodeluje manj modelov (prikazano).

## Prikaz
Sekcija na strani Napoved (`#sec-kombinirana`, lazy loading): trenutna vrednost, graf (debela linija IKOPER43, prosojen pas razpona, ločeno vklopljivi modeli in meritve postaje, črta »zdaj«), 7-dnevna tabela, uteži, čas zadnje osvežitve, metodologija. Meritve postaje (Google Sheets) se prikažejo, kjer so dostopne; sicer opomba.

## Datoteke
`js/combined-config.js`, `combined.js` (čiste funkcije), `combined-data.js`, `combined-ui.js`; `forecast.js` (`fetchCombinedTemperature`), `sheets.js` (`fetchHourlyObservations`, skupen s verifikacijo). Podatki samo v pomnilniku (skupen `cached`), brez dodatnih klicev za zgodovino.

## Testi
`node tests/combined.test.mjs`: povprečje/min/max/razpon, uteži = 100 %, velike razlike, manjkajoč in samo en model, kategorije na mejah, horizonti, lokalni dnevi, prehod DST (25 in 23 ur), zastarelost.
