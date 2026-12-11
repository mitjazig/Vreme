# Sonce, Luna in nebo (faza 11A)

Stran `nebo.html`: zavihki Pregled, Sonce, Luna. Vsi izračuni so lokalni (brez omrežja).

## Moduli

| Datoteka | Vloga |
|---|---|
| `vendor/astronomy.js` | Astronomy Engine 2.1.19 (MIT, https://github.com/cosinekitty/astronomy), nespremenjen modul ES |
| `js/sky-core.js` | lokalni dan, vzhod/zahod, višina in azimut, strani neba, predpomnilnik |
| `js/sky-sun.js` | sončni dan, somraki, zlata/modra ura, letni časi, dolžina dneva |
| `js/sky-moon.js` | mena, osvetljenost, starost, vzhod/zahod, perigej/apogej, deklinacija |
| `js/sky-location.js` | izbrana lokacija (postaja, priljubljeni kraji, lega naprave, `?lat&lon&name`) |
| `js/sky-ui.js`, `js/nebo-page.js` | prikaz |
| `js/astro.js` | obstoječi vmesnik za ostale dele aplikacije, zdaj na istih efemeridah |

## Dogovori

- Dan = koledarski dan v Europe/Ljubljana, tudi za oddaljene kraje.
- Vzhod/zahod: zgornji rob, običajna refrakcija, ravno obzorje.
- Somraki: središče Sonca na −6°, −12°, −18° (brez refrakcije).
- Zlata ura: −4° do +6°; modra ura: −6° do −4°.
- Glavna mena (mlaj, četrtini, polna luna) velja ±12° elongacije okoli natančnega trenutka.
- Rastoča/pojemajoča = osvetljenost; dvigajoča/spuščajoča = deklinacija. To sta različni lastnosti.

## Preverjanje

`node tests/sky.test.mjs` primerja z `tests/fixtures/usno.json` (U.S. Naval Observatory):
vzhodi, zahodi, prehodi in civilni somrak ±2 min, glavne mene in letni časi ±3 min, osvetljenost ±1 %.
Astronomski somrak je preverjen z JPL Horizons. Perigej in apogej sta preverjena le glede smiselnega razpona.
Testni podatki se v aplikaciji ne uporabljajo.
