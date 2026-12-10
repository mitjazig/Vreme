# Klimatološki observatorij (faze 10A–10F)

Stran `klima.html`: Pregled, Anomalije, Metodologija. Vse v brskalniku, podatki v pomnilniku in začasno v zavihku (glej spodaj).

## Viri
- **ERA5** (Open-Meteo Historical API, `models=era5`, dnevno): T povprečna/najvišja/najnižja, padavine. Točki Rakitovec (547 m, privzeto) in Koper (56 m). Naloži se od decembra pred začetkom reference (privzeto 1990) do včeraj; starejše šele ob izbiri.
- **Postaja IKOPER43**: ločena kartica tekočega meseca, brez normale (podatki od 2020).
- **ARSO Koper 1991–2020**: ročni prepis v `js/klima-config.js` (10. 12. 2026), prikazan samo pri lokaciji Koper in samo za primerjavo.

## Metodologija
- Referenca 1991–2020 (izbira: 1981–2010, 1971–2000, 1961–1990, lastna ≥ 10 let).
- Tekoči mesec/sezona/leto proti istemu koledarskemu oknu; zima (DJF) šteje k letu januarja.
- Povprečje T: mesec neveljaven pri ≥ 11 manjkajočih ali ≥ 5 zaporednih dneh (WMO). Vsote in števci zahtevajo vse dni. Normala ≥ 80 % referenčnih let (izbira portala, ni preverjena v WMO-1203).
- Dnevna normala: povprečje ± 5 dni čez referenčna leta.
- Percentil: delež nižjih referenčnih let + polovica enakih.

## ERA5 proti ARSO (Koper, 1991–2020)
T 14,8 proti 15,0 °C; Tmax 17,9 proti 19,3; padavine 1265 proti 988 mm; vroči dnevi 20 proti 39; tropske noči 55 proti 45.

## Omejitve
Open-Meteo brezplačno: 600/min, 5000/h, 10000/dan klicev; dolga obdobja štejejo večkrat. Samo nekomercialna raba. Rekordi, indeksi, trendi, valovi, črte in koledar pridejo v 10B–10F.

## Domača stran
Kartica »Anomalije« primerja **včerajšnji** zaključen dan postaje z istim datumom preteklih let (prej je primerjala nedokončan današnji dan in meritve shranjevala v localStorage).

## Testi
`node tests/klima.test.mjs`

## 10B: rekordi (zavihek Rekordi)
Trije ločeni viri: postaja IKOPER43 (2020–), uradni rekordi ARSO Koper 1950–2020 (ročni prepis), ekstremi ERA5 (označeni, da niso meritve). Izenačitve so prikazane. Postaja: dnevne vrednosti ≥ 18 meritev, mesečne ≥ 95 % dni, letne vseh 12 mesecev; drsečih 24 ur iz števca padavin (luknje > 3 h se ne štejejo). Temperature morja ni.

## 10B: indeksi (zavihek Indeksi)
FD, ID, SU, TR, TXx, TNn, TX90p, TN90p, TX10p, TN10p, WSDI, CSDI, CDD, CWD, Rx1day, Rx5day, R10mm, R20mm, SDII, PRCPTOT, GSL po ETCCDI + lokalni (≥ 30, ≥ 35, tropske noči ≥ 20 °C). Samo popolna leta. Percentili: baza 1961–1990, 5-dnevno okno, kvantil Hyndman–Fan tip 8 (izbira; rezultati se lahko malo razlikujejo od Climpact). Za leta v bazi percentilnih indeksov ni (bootstrap ni implementiran). Dnevi burje in juga niso vključeni.

## Popravljene napake
- List 2021 nima naslovne vrstice: kot padavine se je bral stolpec Q (rosišče). Pravilen je W (`js/sheets.js`), enako pri izhodiščni vrednosti števca.
- `records.html`: letni trend upošteva le popolna leta.

Testi: `node tests/klima-10b.test.mjs`

## 10C: trendi in podnebne črte
- Vrsta od 1961 (ERA5), samo zaključena leta oziroma sezone; trend le pri vsaj 20 letih (izbira portala).
- Linearna regresija, Senov naklon (na desetletje), Mann-Kendall s popravkom variance po Hamed in Rao (1998); popravnega faktorja pod 1 ne uporabimo. Drseča povprečja 5/10/30 let so pripisana zadnjemu letu okna. Brez ekstrapolacije.
- Podnebne črte (zamisel: Ed Hawkins): odstop letnega povprečja od izbranega referenčnega obdobja, simetrična barvna lestvica; izvoz PNG 1200×630 in deljenje, kjer ga brskalnik podpira.

Testi: `node tests/klima-10c.test.mjs`

## Začasna hramba ERA5
Naloženi niz se hrani v `sessionStorage` (do zaprtja zavihka, največ isti dan), da osvežitev strani ne troši urne omejitve Open-Meteo. Gumb »Osveži« podatke naloži na novo.

## 10D: valovi, suša, koledar, na ta dan
- Vročinski val: ≥ 3 dni s povprečno dnevno temperaturo nad 25 °C (Koper) oz. 22 °C (Rakitovec; uvrstitev med hribovita območja je naša). Vir pragov: ARSO.
- Hladni val (definicija portala): ≥ 3 dni s Tmin pod 10. percentilom koledarskega dne v izbranem referenčnem obdobju.
- Sušno obdobje (definicija portala): ≥ 20 dni z < 1 mm.
- Manjkajoč dan niz prekine. Koledar: dnevni odstopi/padavine za leto in preglednica leto × mesec. »Na ta dan«: ERA5 od 1961 in ločeno postaja; nezaključen dan se ne primerja; 29. 2. samo prestopna leta.

Testi: `node tests/klima-10d.test.mjs`

## 10E: veter in primerjave
- Veter samo iz meritev postaje (2020–): vetrovna roža (16 smeri), brezvetrje < 0,5 m/s, vektorsko povprečje smeri in stalnost. Dnevi z burjo/jugom (definicija portala): sunek ≥ 10 m/s iz 0–80° oz. 100–200°; samo dnevi z ≥ 18 meritvami.
- Primerjava dveh let iz ERA5; če eno ni zaključeno, se obe primerjata do istega datuma.
- Primerjava obalne in kraške celice ERA5 (zadnjih 10 polnih let, `elevation=nan`), naloži se le na zahtevo. Kraji znotraj iste celice se ne ločijo.
- Morje: ni klimatologije (ni dovolj dolgega niza v uporabljenem viru).

Testi: `node tests/klima-10e.test.mjs`

## 10F: povzetek, izvoz, domača stran
- Povzetek za mesec ali leto sestavi `js/klima-brief.js` po pravilih (brez AI); nepopolno obdobje je navedeno, manjkajoči podatki niso ničla. Mesto med leti se omeni le v prvih petih in pri vsaj 20 primerljivih letih.
- Izvoz: CSV (podpičje, decimalna vejica), JSON, PNG povzetek; vsi z virom, licenco, lokacijo in obdobji. Tisk: natisne se samo poročilo.
- Domača stran: kartica »Podnebni pregled« ne kliče API sama; uporabi začasno shranjene podatke ali jih naloži na klik.

Testi: `node tests/klima-10f.test.mjs`
