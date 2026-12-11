# Verifikacija vremenskih modelov

Faze: **A – arhiviranje napovedi (narejeno)**, B – metrike in testi, C – dashboard in povzetek.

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

## Test
`node tests/verif-archive.test.mjs`
