# Verifikacija vremenskih modelov

Faze: **A – arhiviranje napovedi (narejeno)**, **B – metrike in testi (narejeno)**, **C – dashboard in povzetek (narejeno)**.

## Arhiv napovedi (faza A)

`.github/workflows/archive.yml` dvakrat dnevno (08:23 in 20:23 UTC, ali ročno prek *Actions → Arhiviraj napovedi → Run workflow*) požene `scripts/archive-publish.sh`, ki z `scripts/archive-forecast.mjs` shrani trenutno napoved na vejo **`forecast-archive`**. Veja vsebuje samo podatke; `main` in `gh-pages` se ne spreminjata.

Branje: `https://raw.githubusercontent.com/mitjazig/Vreme/forecast-archive/archive/index.json`

```
archive/index.json                       seznam posnetkov (file, fetchedAt, runs)
archive/LLLL/MM/LLLL-MM-DDTHHmm.json     en posnetek (čas = pridobitev, UTC), približno 15 KB
```

| Polje | Pomen |
|---|---|
| `fetchedAt` | čas pridobitve napovedi |
| `start`, `hours` | čas veljavnosti prve ure in število ur; ura *i* velja ob `start + i h` |
| `models.<id>.runs` | čas zagona po domenah (`null`, če ni znan) |
| `temp` °C, `rh` %, `pmsl` hPa, `wind`/`gust` m/s, `dir` °, `precip` mm | napovedane vrednosti; `precip` je vsota v uri pred časom veljavnosti; `null` = ni podatka |
| `elevation` | višina, na katero je Open-Meteo preračunal točko |

Modeli: `ecmwf_ifs025`, `icon_seamless` (ICON-D2, ICON-EU, ICON), `gfs_seamless`.

### Pravila
- Shranijo se samo ure, katerih celoten interval je **po** času pridobitve, do 168 ur vnaprej. Analize in reanalize se ne arhivirajo.
- Horizont napovedi = čas veljavnosti − `fetchedAt` (znan vedno). Čas od zagona se lahko izračuna iz `runs`; pri sestavljenih (seamless) modelih za posamezno uro ni mogoče z gotovostjo reči, iz katere domene je.
- Če so vsi zagoni enaki kot pri zadnjem posnetku, se nič ne zapiše. Obstoječe datoteke se nikoli ne prepišejo.
- Velikost: približno 11 MB na leto.

### Omejitve
- GitHubovi urniki lahko zamujajo ali izpadejo; izpuščenih posnetkov ni mogoče pridobiti za nazaj.
- V javnem repozitoriju GitHub izklopi urnik po 60 dneh brez aktivnosti (ponovni vklop v zavihku *Actions*).
- Vir: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, brezplačno za nekomercialno rabo). Ključ ni potreben.

## Metrike (faza B)

`js/verif-config.js` (parametri, horizonti, meje), `js/verif-metrics.js` (čiste funkcije; MAE/RMSE/bias in skupni nabor iz `js/verification.js`).

| Parameter | Metrike | Podrobnosti |
|---|---|---|
| T, vlaga, tlak, veter, sunki | MAE, RMSE, bias, največja napaka, delež v toleranci | urno |
| Najvišja/najnižja T | enako | iz istih ur za meritev in vse modele; dan potrebuje ≥ 80 % ur |
| Smer vetra | krožna MAE/RMSE, vektorski srednji odklon | samo pri izmerjenem vetru ≥ 1 m/s; ob razpršenih napakah odklon ni naveden |
| Dnevne padavine | MAE, RMSE, bias | postaja: največji dnevni seštevek (potreben odčitek po 22. uri); model: vse ure dneva |
| Pojav padavin | POD, FAR, CSI | dan z ≥ 1 mm; nedoločeno ostane prazno, ne 0 |

**Najboljši model** (po MAE, pri pojavu padavin po CSI) se razglasi le ob ≥ 2 modelih, ≥ 24 urah oziroma ≥ 14 dneh, ≥ 70 % pokritosti, pri padavinah še ≥ 10 deževnih dneh, in ob razliki nad pragom izenačenja (`tie`).

**Horizonti:** lasten arhiv natančno (veljavnost − pridobitev); Previous Runs približno: 0–24 h = zadnji zagon, 24–48 h = `previous_day1`, 48–72 h = `previous_day2`, 3–5 dni = `previous_day4`, 5–7 dni = `previous_day6`.

### Znane lastnosti meritev (preizkus na 90 dneh do 10. 12. 2026)
- **Tlak:** postaja približno 7 hPa pod vsemi modeli – verjetno umeritev senzorja.
- **Smer vetra:** napaka vseh modelov okoli 95° (kot naključna), le četrtina ur ima veter ≥ 1 m/s. Lestvice zaradi nizke pokritosti ni.
- **Veter:** senzor je v zavetrju, modeli ga sistematično precenjujejo.

## Dashboard (faza C)

`verifikacija.html` (povezava na domači strani pod »Podrobna statistika modelov«). Izbira parametra, obdobja (7/30/90/365 dni, vse od 1. 3. 2024), horizonta in vira (Previous Runs ali lasten arhiv). Prikaz: povzetek, lestvica z razlago, preglednica, grafi (napoved in meritev, napaka skozi čas, bias po uri dneva oziroma mesecu), dnevni maksimumi/minimumi, natančnost po horizontih, pregled vseh parametrov.

- `js/verif-data.js` nalaga po koledarskih letih in samo potrebne spremenljivke; vse ostane v pomnilniku. Iz lastnega arhiva največ 200 posnetkov (približno 100 dni).
- `js/verif-summary.js` – povzetek in razlaga izključno iz izračunanih rezultatov.
- Meritve se usklajujejo po UTC (`timeUtc` v `js/sheets.js`).

## Priprava na lastno napoved
`analyze()` vrne za vsak model, parameter in horizont `n`, `bias`, `mae` ter pare napoved–meritev; iz tega se lahko pozneje izračunajo uteži in popravek biasa (tudi sezonski, z izbiro obdobja). Produkcijska napoved se ne spreminja.

## Testi
`node tests/verif-archive.test.mjs` · `node tests/verif-metrics.test.mjs` · `node tests/verif-summary.test.mjs`
