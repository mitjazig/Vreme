# Agrometeorologija (faze 9A, 9B)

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

## 9B-2: potencialna vodna potreba kulture
- **ETc = Kc · ET₀** (FAO-56, en. 58). Kc iz FAO-56, Tab. 12 (Allen idr. 1998) za 15 skupin kultur (paradižnik, paprika, kumare, bučke, krompir, solata, čebula, česen, fižol, grah, jagode, oljka, vinska trta, jablana/češnja/hruška, breskev/marelica). **Smokve ni v tabeli, zato ni vključena** (Kc se ne ugiba).
- Faza rasti (začetna/srednja/pozna) jo izbere uporabnik; brez izbire se prikaže **razpon** ETc med najnižjim in najvišjim Kc. Faze se ne izpeljuje iz datuma. Izbira se ne shranjuje.
- Okna: 7 in 14 dni nazaj, 7 dni naprej (model). **ETc − P** = klimatska primerjava, ne bilanca parcele. Padavine so surove.
- **Kategorije potrebe niso opredeljene** (ni citiranega vira za meje); prikazane so samo številke. Premalo podatkov (< 80 % dni v oknu) → »premalo podatkov«, ne »majhna potreba«.
- Kc velja za subhumidno podnebje (RHmin 45 %, veter 2 m/s); v burji in suši je lahko dejanska poraba večja.
- Datoteke: `js/agro-crops.js`, `js/agro-irrigation.js`, `tests/agro-irrigation.test.mjs`.

## 9B-3: pregled noči (pozeba)
- Naslednje 3 noči, okno 18.00–9.00 (pred 9. uro je prva noč tekoča). Brez novih klicev: urni podatki treh modelov, ki jih uporabljajo opozorila.
- Najnižja T na 2 m (mediana in razpon), ocena pri tleh, ura minimuma, ure pod 0 °C, rosišče, oblačnost, veter, ujemanje modelov. Model šteje pri ≥ 80 % ur.
- Ocena pri tleh in pragi so isti kot v opozorilih (`alerts-config.js`, `T.frost*`). Sezona opozoril ostane marec–maj in oktober.
- Tip ohlajanja: sevalno (oblačnost ≤ 40 % in veter ≤ 10 km/h), vetrovno (veter > 10 km/h in T ≤ 0 °C), sicer nedoločeno.
- Pragov po kulturah ni (brez citiranega vira).
- Datoteke: `js/agro-frost.js`, `tests/agro-frost.test.mjs`.

## 9C-1: oljkarstvo (zavihek Oljkarstvo)
- **Pozeba:** najnižja nočna T (3 noči, kot Pregled noči) proti orientacijskim mejam: rast −2, mlada drevesa −7, mirovanje −13 °C (starejši slovenski viri, dlib.si). »Blizu« = do 2 °C nad mejo (izbira portala).
- **Voda in vročina:** obstoječa vodna bilanca, ETc za oljko, vroči dnevi.
- **Oljčna muha:** ure 16–35 °C in dnevi ≥ 32 °C (UC IPM). Samo vremenske razmere, brez napovedi napada in brez nasvetov za škropljenje.
- **Okna za opravila:** pravila portala v `js/agro-olive.js` (`TASKS`), 7.–18. ura, vsaj 3 ure.
- Niso vključene glivične bolezni (ni podatkov o omočenosti listov) in razmere med cvetenjem.
- Datoteke: `js/agro-olive.js`, `js/agro-olive-ui.js`, `tests/agro-olive.test.mjs`.

## 9C-2: vinogradništvo (zavihek Vinogradništvo)
- **Toplota:** Winkler (1. 4.–31. 10., baza 10 °C; razredi I–V po mejah 1389/1667/1944/2222 °C·dan, preračun iz °F; samo po koncu sezone in ob ≥ 95 % dni). Huglin (1. 4.–30. 9., k = 1,04), brez razreda.
- **Pozeba:** samo ko uporabnik označi, da je trta brstela; ≤ 0 °C nevarnost, ≤ 2 °C blizu (pravilo portala).
- **Peronospora:** 48 h z ≥ 10 mm in T ≥ 10 °C; poganjke ≥ 10 cm potrdi uporabnik.
- **Oidij:** dnevi s ≥ 6 zaporednimi urami 21–30 °C (14 dni); ne celoten Gubler–Thomas.
- **Botritis:** ure 15–20 °C z dežjem ali RH ≥ 90 % (nadomestek za omočenost), brez stopnje tveganja.
- Bolezni samo april–oktober; dodaten urni zahtevek šele ob odprtju zavihka. Brez diagnoz in nasvetov za škropljenje.
- Datoteke: `js/agro-vine.js`, `js/agro-vine-ui.js`, `tests/agro-vine.test.mjs`.
