# Vreme v živo – faza 5A (strele in nevihte)

Stran `live.html`. Zemljevid (Leaflet) in vsi zunanji viri se naložijo šele, ko sekcija pride v vidno polje (IntersectionObserver); osveževanje je ustavljeno v skritem zavihku.

## Kaj prikazuje
- **Modelski nevihtni potencial** (motor opozoril, faza 3) – lastni izračun, ne zaznava strel in ne uradno opozorilo.
- **Zaznane strele:** *surovih podatkov o posameznih strelah ni* (Blitzortung nima javnega API-ja in je namenjen nekomercialni rabi; LightningMaps nima dokumentiranega API-ja). Zato **ni** števila zaznav, razdalje in smeri najbližje strele. Če bo na voljo dovoljen vir, se doda brez spremembe arhitekture (`live-geo.js` že vsebuje Haversine in azimut).
- **Zemljevid:** postaja IKOPER43, krogi 5/10/25/50/100 km, radar (RainViewer, zadnja sličica, največja naravna povečava 7), strele iz satelita (EUMETSAT MTG-LI, sloj `mtg_fd:li_afa`, 30 s akumulacija, korak 5 min, zahtevan čas = zdaj − 10 min), prosojnost, legenda, celozaslonski način, gumb »Koper«, klik = razdalja in smer od postaje.
- Uradna opozorila ARSO imajo prednost; povezava je vedno prikazana.

## Viri in navedbe
RainViewer (CORS `*`, brez ključa, navedba obvezna, osebna/malo skupnostna raba), EUMETSAT WMS (CORS `*`, navedba »© EUMETSAT«), OpenStreetMap. Leaflet 1.9.4 se nalaga z unpkg kot na strani Napoved (vendoriranje čaka na potrditev).

## Omejitve
- MTG-LI je slika zaznanih utripov (ne seznam strel); prazna slika ne pomeni, da je varno.
- Radar: sličice so pretekle; napovedi ni (RainViewer od 2026 ne ponuja nowcast).
- Nevihtne aktivnosti ni mogoče enačiti s točo.
- Povezave z indeksi (kritična omejitev ob zaznanih strelah) niso dodane, ker ni zanesljivega vira zaznav; modelski nevihtni potencial že omejuje indekse.

## Testi
`node tests/live-geo.test.mjs` (Haversine, azimut, smeri neba, časovna rezina WMS, polnoč). Ročno: zemljevid, plasti, prosojnost, popup, celozaslonski način, izpad radarja (preostanek deluje), mobilni prikaz 375 px.
