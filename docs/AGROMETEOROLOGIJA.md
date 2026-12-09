# Agrometeorologija (faza 9A)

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
