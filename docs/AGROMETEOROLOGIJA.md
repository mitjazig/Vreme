# Agrometeorologija (faze 9A, 9B-1)

Stran `agro.html` (Pregled, Tla in voda). Vse v odjemalcu, podatki samo v pomnilniku.

## Viri (vsaka vrednost je označena)
- **meritev postaje**: padavine (dežemer, Google Sheets). Dan je popoln pri ≥ 18 urnih zapisih; dnevna vsota = maksimum števca `Preciptotal` v lokalnem dnevu.
- **model**: Open-Meteo napoved (tla 0–54 cm, vlažnost 0–81 cm, ET₀, padavine). Tla so samo ECMWF/ICON (GFS jih nima), prikazana kot privzeti model Open-Meteo.
- **reanaliza ERA5**: Open-Meteo Historical API (do včeraj), nadomestilo za padavine ob manjkajočih dnevih in vir za ET₀ ter temperature.
- **izračun**: bilance, sušno obdobje, GDD.

## Metodologija
- Klimatska vodna bilanca = P − ET₀ (ni bilanca parcele, ni razglasitev suše).
- Sušno obdobje: zaporedni dnevi < 1 mm; manjkajoč dan prekine štetje.
- Obdobje se prikaže le pri ≥ 80 % pokritosti dni.
- GDD = max(0, (Tmax+Tmin)/2 − baza), baza 0/5/10 °C po izbiri.
- Pozeba/vročina: obstoječi motor lokalnih opozoril (ne duplicira).
- Pragov za rastline ni (pridejo z viri v 9B+). SPI/SPEI, namakanje, kulture niso del 9A.

## Datoteke
`js/agro-config.js`, `agro-water.js`, `agro-gdd.js`, `agro-brief.js`, `agro-data.js`, `agro-ui.js`, `agro-page.js`, `agro.html`, `tests/agro.test.mjs`.

## 9B-1: SPI in SPEI (zavihek Statistika)
- Okna 1, 3, 6, 12 mesecev; zadnjih 24 mesecev v grafu. Samo popolni meseci (do konca prejšnjega meseca).
- Referenca 1991–2020, vir **ERA5** (en lazy klic ob odprtju zavihka, samo v pomnilniku). Postaja se v niz ne meša (podatki od 2020, meri več padavin kot ERA5).
- **SPI** (McKee idr. 1993): gama porazdelitev (Thom), ničelni meseci z verjetnostjo q. **SPEI** (Vicente-Serrano idr. 2010): log-logistična (PWM) nad P − ET₀. Prileganje ločeno za vsak koledarski mesec in okno.
- Razredi: ≥2 skrajno vlažno, 1,5–1,99 zelo vlažno, 1–1,49 zmerno vlažno, (−1, 1) običajno, −1 do −1,49 zmerno suho, −1,5 do −1,99 zelo suho, ≤−2 skrajno suho.
- Brez vrednosti, če je < 30 let reference ali okno nepopolno. Ni uradna razglasitev suše.
- Datoteke: `js/agro-spi.js`, `tests/agro-spi.test.mjs`.
