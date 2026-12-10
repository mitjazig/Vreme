/** Zavihka »Rekordi« in »Indeksi« klimatološkega observatorija (10B). */
import { KLIMA, ARSO_KOPER, nb } from './klima-config.js';
import { loadEra5, loadStationAll } from './klima-data.js';
import * as I from './klima-indices.js';
import * as R from './klima-records.js';
import { localDateKey } from './alerts-engine.js';
import { CHART, baseChartOptions } from './chart-theme.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ok = (v) => v != null && Number.isFinite(v);
const num = (v, d = 1) => (ok(v) ? v.toFixed(d).replace('.', ',') : '–');
const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
const label = (k) => {
  if (k.length === 4) return k;
  const [y, m, d] = k.split('-').map(Number);
  return k.length === 7 ? `${MONTHS[m - 1]} ${y}` : `${d}. ${m}. ${y}`;
};
const dates = (keys) => `${keys.slice(0, 3).map(label).join(', ')}${keys.length > 3 ? ` in še ${keys.length - 3}` : ''}${keys.length > 1 ? ' (izenačeno)' : ''}`;
const src = (cls, text) => `<span class="agro-src agro-src--${cls}">${text}</span>`;
const card = (title, icon, body, sub = '') => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${sub}</p></div></div><div class="agro-body">${nb(body)}</div></section>`;
const table = (rows) => `<table class="agro-tbl agro-tbl--wide"><thead><tr><th>Rekord</th><th>Vrednost</th><th>Kdaj</th></tr></thead><tbody>${rows.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td><strong>${b}</strong></td><td>${c}</td></tr>`).join('')}</tbody></table>`;

const row = (title, e, unit, d = 1) => [title, e ? `${num(e.value, d)} ${unit}` : '–', e ? dates(e.keys) : 'premalo podatkov'];
const spellRow = (title, s) => [title, s ? `${s.value} dni` : '–', s ? `${s.spells.slice(0, 2).map((x) => `${label(x.from)} – ${label(x.to)}`).join('; ')}${s.spells.length > 1 ? ` (izenačeno, ${s.spells.length}×)` : ''}` : 'premalo podatkov'];

/** Vrstice, skupne obema viroma (dnevni niz z tmean, tmax, tmin, p). */
function commonRows(days, agg, absMaxField, absMinField) {
  return [
    row('Najvišja temperatura', R.extreme(days, absMaxField), '°C'),
    row('Najnižja temperatura', R.extreme(days, absMinField, 'min'), '°C'),
    row('Najtoplejši dan (dnevno povprečje)', R.extreme(days, 'tmean', 'max', 1), '°C'),
    row('Najhladnejši dan (dnevno povprečje)', R.extreme(days, 'tmean', 'min', 1), '°C'),
    row('Najtoplejša noč (najvišji dnevni minimum)', R.extreme(days, 'tmin'), '°C'),
    row('Najhladnejša noč', R.extreme(days, 'tmin', 'min'), '°C'),
    row('Najtoplejši mesec', R.extreme(agg.months, 'tmean'), '°C'),
    row('Najhladnejši mesec', R.extreme(agg.months, 'tmean', 'min'), '°C'),
    row('Najtoplejše leto', R.extreme(agg.years, 'tmean'), '°C'),
    row('Najhladnejše leto', R.extreme(agg.years, 'tmean', 'min'), '°C'),
    row('Največ padavin v koledarskem dnevu', R.extreme(days, 'p', 'max', 1), 'mm'),
    row('Največ mesečnih padavin', R.extreme(agg.months, 'p', 'max', 0), 'mm', 0),
    row('Največ letnih padavin', R.extreme(agg.years, 'p', 'max', 0), 'mm', 0),
    spellRow('Najdaljše sušno obdobje (< 1 mm)', R.longestSpell(days, (p) => p < 1)),
    spellRow('Najdaljše mokro obdobje (≥ 1 mm)', R.longestSpell(days, (p) => p >= 1)),
  ];
}

export function stationRecordsHtml({ readings, failed }, todayKey) {
  const all = R.stationDays(readings, (t) => localDateKey(t.getTime()));
  // današnji dan še ni zaključen: v dnevnih statistikah ga ni, v absolutnih skrajnih vrednostih pa je
  const days = all.map((d) => (d.key === todayKey ? { ...d, tmean: null, tmax: null, tmin: null, p: null } : d));
  const agg = R.aggregates(days.filter((d) => d.key !== todayKey));
  const r24 = R.rolling24h(readings);
  const gust = R.extreme(days, 'gust', 'max', 1);
  const when = (ms) => new Date(ms).toLocaleString('sl-SI', { timeZone: 'Europe/Ljubljana', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const rows = [
    ...commonRows(days, agg, 'absMax', 'absMin'),
    ['Največ padavin v zaporednih 24 urah', r24 ? `${num(r24.value)} mm` : '–', r24 ? `${when(r24.from)} – ${when(r24.to)}` : 'premalo podatkov'],
    ['Najmočnejši sunek vetra', gust ? `${num(gust.value)} m/s (${num(gust.value * 3.6, 0)} km/h)` : '–', gust ? dates(gust.keys) : 'premalo podatkov'],
    row('Najvišji zračni tlak', R.extreme(days, 'pmax', 'max', 1), 'hPa'),
    row('Najnižji zračni tlak', R.extreme(days, 'pmin', 'min', 1), 'hPa'),
  ];
  return card('Rekordi postaje IKOPER43', '📡', `${table(rows)}
    <p class="agro-note">Vrsta podatka: meritve amaterske postaje (urni zapisi), Rakitovec 547 m, ${label(all[0].key)} – ${label(all.at(-1).key)}. Niz je prekratek za klimatološke sklepe in ni homogeniziran; posamezne vrednosti (zlasti tlak in veter) lahko vsebujejo napake senzorja. Dnevne vrednosti zahtevajo vsaj 18 meritev, mesečne 95 % dni, letne vseh 12 mesecev. Temperature morja postaja ne meri.${failed.length ? ` Manjkajo leta: ${failed.join(', ')}.` : ''}</p>`, `${src('station', 'meritev postaje')}`);
}

export function era5RecordsHtml(data, locationId) {
  const from = `${data.startYear}-01-01`;
  const days = [...data.map.values()].filter((d) => d.key >= from).sort((a, b) => (a.key < b.key ? -1 : 1));
  const agg = R.aggregates(days, 1);
  const loc = KLIMA.locations[locationId];
  return card('Ekstremi v reanalizi ERA5', '🛰️', `${table(commonRows(days, agg, 'tmax', 'tmin'))}
    <p class="agro-note"><strong>To niso izmerjeni rekordi.</strong> Modelska reanaliza za točko ${esc(loc.label)}, ${label(from)} – ${label(data.lastKey)}; skrajne vrednosti praviloma podcenjuje.</p>`, src('reanalysis', 'reanaliza ERA5'));
}

function arsoHtml() {
  return card('Uradni rekordi ARSO – Koper', '🏛️', `${table(ARSO_KOPER_RECORDS_ROWS())}
    <p class="agro-note">Meritve ARSO, postaja Koper (56 m), obdobje 1950–2020 po uradni preglednici (ročni prepis 10. 12. 2026). Poznejši rekordi niso zajeti. <a class="inline-link" href="${ARSO_KOPER.url}" target="_blank" rel="noopener">Vir: ARSO</a>.</p>`, src('station', 'meritve ARSO'));
}
const ARSO_KOPER_RECORDS_ROWS = () => R.ARSO_KOPER_RECORDS;

export async function renderRecords(host, data, locationId, isCurrent) {
  host.innerHTML = `<div id="rec-station"><p class="forecast-loading">Nalagam meritve postaje (vsa leta)…</p></div>${arsoHtml()}${era5RecordsHtml(data, locationId)}`;
  const slot = host.querySelector('#rec-station');
  try {
    const st = await loadStationAll();
    if (isCurrent()) slot.innerHTML = stationRecordsHtml(st, localDateKey(Date.now()));
  } catch (err) {
    if (isCurrent()) slot.innerHTML = `<p class="verif-msg">Rekordov postaje ni mogoče izračunati (${esc(err.message)}).</p>`;
  }
}

/* ——— Indeksi ——— */
let selected = 'SU';
let chart = null;
const thresholdsCache = new Map();

export async function renderIndices(host, data, locationId, period, isCurrent) {
  host.innerHTML = '<p class="forecast-loading">Nalagam podatke od 1961 za percentilne indekse…</p>';
  let full = data;
  let warn = '';
  try {
    full = await loadEra5(locationId, I.BASE[0]);
  } catch (err) {
    warn = `<p class="agro-status agro-status--warn" role="alert">Baze 1961–1990 ni bilo mogoče naložiti (${esc(err.message)}). Percentilni indeksi niso prikazani.</p>`;
  }
  if (!isCurrent()) return;
  let th = thresholdsCache.get(locationId) ?? null;
  if (!th && full.startYear <= I.BASE[0]) {
    th = I.percentileThresholds(full.map);
    if (th) thresholdsCache.set(locationId, th);
  }
  const lastYear = Number(full.lastKey.slice(0, 4)) - (full.lastKey.slice(5) === '12-31' ? 0 : 1);
  const series = I.indexSeries(full.map, full.startYear, lastYear, th);
  if (!series.length) { host.innerHTML = `${warn}<p class="verif-msg">Ni popolnih let.</p>`; return; }
  const last = series.at(-1);
  const groups = [...new Set(I.INDICES.map((x) => x.group))];
  const rows = groups.map((g) => `<tr class="klima-group"><th colspan="3">${g}</th></tr>${I.INDICES.filter((x) => x.group === g).map((x) => {
    const mean = I.periodMean(series, x.id, period);
    // znotraj baze percentilnih indeksov ni (brez bootstrapa), zato povprečja prekrivajočega obdobja ne podajamo
    return `<tr><th scope="row">${x.name}</th><td><strong>${num(last[x.id], x.dec)}</strong> ${ok(last[x.id]) ? x.unit : ''}</td><td class="muted">${num(mean, 1)}</td></tr>`;
  }).join('')}`).join('');
  host.innerHTML = `${warn}${card('Klimatološki indeks po letih', '📊', `<div class="agro-form"><label>Indeks <select id="idx-select">${groups.map((g) => `<optgroup label="${g}">${I.INDICES.filter((x) => x.group === g).map((x) => `<option value="${x.id}" ${x.id === selected ? 'selected' : ''}>${x.name}</option>`).join('')}</optgroup>`).join('')}</select></label></div>
      <p id="idx-text" class="agro-line"></p><div class="agro-chart"><canvas id="idx-chart" role="img" aria-label="Indeks po letih"></canvas></div>`, `${src('reanalysis', 'reanaliza ERA5')} ${src('calc', 'izračun')} samo popolna leta ${series[0].year}–${last.year}`)}
    ${card(`Vsi indeksi za leto ${last.year}`, '📋', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th>Indeks</th><th>${last.year}</th><th>povprečje ${period[0]}–${period[1]}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="agro-note">Definicije po <a class="inline-link" href="https://etccdi.pacificclimate.org/list_27_indices.shtml" target="_blank" rel="noopener">ETCCDI</a>; TXx, TNn, Rx1day in Rx5day so tu letne vrednosti. Percentilni indeksi: baza 1961–1990, 5-dnevno okno, kvantil tipa 8; za leta znotraj baze niso prikazani (postopek bootstrap ni implementiran), zato tudi povprečja obdobij, ki se z njo prekrivajo, manjkajo. Vrednosti veljajo za reanalizo, ne za meritve.</p>`, src('calc', 'izračun'))}`;

  const draw = () => {
    const x = I.INDICES.find((i) => i.id === selected);
    host.querySelector('#idx-text').textContent = x.text;
    const el = host.querySelector('#idx-chart');
    if (!el || !window.Chart) return;
    chart?.destroy();
    const usable = series.filter((r) => ok(r[selected]));
    chart = new window.Chart(el, {
      type: 'bar',
      data: { labels: usable.map((r) => r.year), datasets: [{ label: `${x.id} (${x.unit})`, data: usable.map((r) => r[selected]), backgroundColor: x.group === 'Padavine' ? '#34d399' : '#fb923c' }] },
      options: baseChartOptions({
        scales: {
          x: { ticks: { color: CHART.text, font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: CHART.grid } },
          y: { ticks: { color: CHART.text }, grid: { color: CHART.grid }, title: { display: true, text: x.unit, color: CHART.text } },
        },
        plugins: { legend: { display: false } },
      }),
    });
  };
  host.querySelector('#idx-select').addEventListener('change', (e) => { selected = e.target.value; draw(); });
  draw();
}
