/** Agrometeorologija – prikaz (faza 9A: Pregled, Tla in voda). Vrednosti so označene z virom. */
import { AGRO } from './agro-config.js';
import { loadAgro, loadAgroClimate } from './agro-data.js';
import { monthlyTotals, indexAt, indexSeries, lastCompleteMonth, classify, CLASSES, SPI_REF } from './agro-spi.js';
import { rainLastHours, sumPeriod, waterBalance, cumulativeBalance, monthlyBalance, dryStreak, forecastRain, periodDays, addDays } from './agro-water.js';
import { gddSeries, seasonStats, GDD_METHOD } from './agro-gdd.js';
import { agroBrief } from './agro-brief.js';
import { CROPS, CROPS_NO_SOURCE, STAGES, KC_SOURCE } from './agro-crops.js';
import { cropNeed } from './agro-irrigation.js';
import { frostNights, frostAlertSeason } from './agro-frost.js';
import { whenText } from './alerts-engine.js';
import { CHART, baseChartOptions } from './chart-theme.js';
import { oliveHtml } from './agro-olive-ui.js';
import { mountVine } from './agro-vine-ui.js';

const TZ = 'Europe/Ljubljana';
const HOUR = 3600_000;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = (v) => (v == null ? '–' : v.toFixed(1).replace('.', ','));
const f0 = (v) => (v == null ? '–' : String(Math.round(v)));
const f2 = (v) => (v == null ? '–' : v.toFixed(2).replace('.', ','));
const sgn = (v) => (v == null ? '–' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}`);
const clock = (ms) => new Date(ms).toLocaleTimeString('sl-SI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dShort = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('sl-SI', { day: 'numeric', month: 'numeric' });
const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];

const src = (k) => `<span class="agro-src agro-src--${AGRO.sources[k].cls}">${AGRO.sources[k].label}</span>`;
const srcFromList = (list) => (list?.length ? list.map((s) => src(s)).join(' ') : '');

let data = null;
let view = null;
let charts = {};
let chartDays = 30;
let gddBase = AGRO.gddDefaultBase;
let stats = null;
let statsPending = false;
let spiScale = 3;
let irrCrop = 'tomato';
let irrStage = '';

/* ——— izračun pogleda ——— */
function compute(d) {
  const { days, forecast, readings, todayKey, yesterday, now } = d;
  const v = { todayKey, yesterday };
  // tla (model)
  v.soil = null;
  if (forecast) {
    const t = forecast.times;
    let i = -1;
    for (let k = 0; k < t.length; k++) if (t[k] <= now) i = k;
    const past = (arr) => arr.slice(Math.max(0, i - 14 * 24), i + 1).filter((x) => x != null);
    v.soil = {
      temp: AGRO.soilTemp.map((s) => { const a = forecast.hours[s.key]; return { ...s, now: a?.[i] ?? null, d24: a?.[i] != null && a?.[i - 24] != null ? a[i] - a[i - 24] : null }; }),
      moist: AGRO.soilMoisture.map((s) => { const a = forecast.hours[s.key] ?? []; const p = past(a); return { ...s, now: a[i] ?? null, min: p.length ? Math.min(...p) : null, max: p.length ? Math.max(...p) : null, n: p.length }; }),
    };
    v.soil.any = v.soil.temp.some((x) => x.now != null) || v.soil.moist.some((x) => x.now != null);
  }
  v.rain24 = readings?.length ? rainLastHours(readings, now, 24) : null;
  v.periods = AGRO.periodsDays.filter((n) => n > 1).map((n) => ({ n, p: sumPeriod(days, yesterday, n, 'p'), et0: sumPeriod(days, yesterday, n, 'et0'), wb: waterBalance(days, yesterday, n) }));
  v.fc3 = forecastRain(days, todayKey, 3);
  v.fc7 = forecastRain(days, todayKey, 7);
  v.dry = dryStreak(days, yesterday, 90);
  v.gdd = gddSeries(days, gddBase, d.jan1, yesterday);
  v.season = seasonStats(days, d.jan1, yesterday);
  v.monthly = monthlyBalance(days, todayKey).filter((m) => m.month >= d.jan1.slice(0, 7));
  const events = (d.alerts?.events ?? []).filter((e) => ['frost', 'heat', 'heatLoad', 'rainIntense', 'rainProlonged', 'bora', 'ice'].includes(e.hazard));
  v.events = events;
  return v;
}

function briefHtml(v, d) {
  const p7 = v.periods.find((p) => p.n === 7);
  const m = v.soil?.moist.find((s) => s.key === 'soil_moisture_3_to_9cm' && s.now != null && s.min != null);
  const evs = v.events.slice(0, 3).map((e) => `${e.title}: ${whenText(e, d.alerts.now)}.`);
  const lines = agroBrief({
    rain7: p7 ? { value: p7.p.value, enough: p7.p.enough, sources: p7.wb.pSources } : null,
    et07: p7?.et0, wb7: p7?.wb, dry: v.dry, fcRain3: v.fc3,
    soil: m ? { label: m.label, value: m.now, min: m.min, max: m.max } : null,
    events: evs.length ? [`Lokalna opozorila (lastni izračun, ne uradna): ${evs.join(' ')}`] : [],
  });
  return `<p class="agro-brief">${lines.map(esc).join(' ')}</p>`;
}

/* ——— kartice ——— */
const card = (title, icon, body, srcHtml = '') => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${srcHtml}</p></div></div><div class="agro-body">${body}</div></section>`;

function soilCard(v) {
  if (!v.soil?.any) return card('Tla (model)', '🌱', '<p class="verif-msg">Podatkov o tleh ni. To ne pomeni, da so tla suha ali vlažna.</p>', src('model'));
  const t = v.soil.temp.map((s) => `<tr><th scope="row">${s.label}</th><td>${f1(s.now)} °C</td><td class="muted">${s.d24 == null ? '' : `${s.d24 >= 0 ? '+' : '−'}${Math.abs(s.d24).toFixed(1).replace('.', ',')} / 24 h`}</td></tr>`).join('');
  const m = v.soil.moist.map((s) => `<tr><th scope="row">${s.label}</th><td>${f2(s.now)} m³/m³</td><td class="muted">${s.n ? `14 d: ${f2(s.min)}–${f2(s.max)}` : ''}</td></tr>`).join('');
  return card('Tla (model)', '🌱', `<h4 class="agro-h">Temperatura tal</h4><table class="agro-tbl"><tbody>${t}</tbody></table><h4 class="agro-h">Vlažnost tal</h4><table class="agro-tbl"><tbody>${m}</tbody></table>
    <p class="agro-note">Modelska ocena za mrežno točko (547 m), <strong>ne meritev na parceli</strong>. Postaja IKOPER43 nima senzorjev tal.</p>`, src('model'));
}

function rainCard(v) {
  const r24 = v.rain24?.enough ? `${f1(v.rain24.mm)} mm` : '<span class="muted">ni podatkov postaje</span>';
  const rows = v.periods.map((p) => `<tr><th scope="row">${p.n} dni</th><td>${p.p.enough ? `${f0(p.p.value)} mm` : '<span class="muted">premalo podatkov</span>'}</td><td class="muted">${p.p.enough ? `${Math.round(p.p.coverage * 100)} % dni` : ''}</td></tr>`).join('');
  const fc = (n, o) => (o.have >= Math.min(n, 3) ? `${f0(o.value)} mm` : '–');
  return card('Padavine', '🌧️', `<p class="agro-big">${r24}<span class="agro-big__lbl"> v zadnjih 24 urah (dežemer postaje)</span></p>
    <table class="agro-tbl"><caption class="agro-cap">Do včeraj (${dShort(v.yesterday)})</caption><tbody>${rows}</tbody></table>
    <p class="agro-line">Napoved (model): naslednje 3 dni <strong>${fc(3, v.fc3)}</strong> · 7 dni <strong>${fc(7, v.fc7)}</strong></p>
    <p class="agro-note">Meritve postaje ob manjkajočih dnevih zamenja reanaliza ERA5 (označeno); reanaliza podcenjuje padavine na Krasu. Za obdobje velja najmanj ${Math.round(AGRO.minCoverage * 100)} % pokritosti.</p>`, `${src('station')} ${src('reanalysis')} ${src('model')}`);
}

function waterCard(v) {
  const rows = v.periods.map((p) => `<tr><th scope="row">${p.n} dni</th><td>${p.wb.enough ? `<strong class="${p.wb.balance < 0 ? 'agro-neg' : 'agro-pos'}">${sgn(p.wb.balance)} mm</strong>` : '<span class="muted">premalo podatkov</span>'}</td><td class="muted">${p.et0.enough ? `ET₀ ${f0(p.et0.value)} mm` : ''}</td></tr>`).join('');
  const dry = v.dry.endedByMissing && v.dry.current === 0 ? 'ni podatkov' : `${v.dry.current} dni`;
  return card('Vodna bilanca in suša', '💧', `<table class="agro-tbl"><caption class="agro-cap">Klimatska vodna bilanca P − ET₀ (do včeraj)</caption><tbody>${rows}</tbody></table>
    <p class="agro-line">Trenutno sušno obdobje (dnevi &lt; ${AGRO.dryDayMm} mm): <strong>${dry}</strong> · najdaljše v 90 dneh: <strong>${v.dry.longest} dni</strong></p>
    <p class="agro-note">Klimatska bilanca <strong>ni</strong> bilanca parcele (brez zaloge vode v tleh, korenin, odtoka, namakanja) in ni razglasitev suše. Negativna vrednost pomeni, da je atmosfera potegnila več vode, kot je padlo.</p>`, `${src('calc')} ${src('reanalysis')} ${src('station')}`);
}

function frostHeatCard(v, d) {
  const evs = v.events.filter((e) => ['frost', 'heat', 'heatLoad', 'ice'].includes(e.hazard));
  const hz = d.alerts?.hazards ?? {};
  const noData = ['frost', 'heat'].some((h) => hz[h]?.status === 'nodata');
  let body;
  if (!d.alerts?.anyData) body = '<p class="verif-msg">Napovedi za oceno pozebe in vročine ni na voljo. To ne pomeni, da nevarnosti ni.</p>';
  else if (!evs.length) body = `<p class="agro-line">Za naslednjih 72 ur ni opozoril za pozebo, poledico ali visoko vročino${noData ? ' (za nekatere nevarnosti manjkajo podatki)' : ''}. Opozorila o pozebi so sezonska; nočne temperature so v Pregledu noči.</p>`;
  else body = `<ul class="alert-list">${evs.map((e) => `<li class="alert-row alert-row--l${e.level}"><span class="alert-row__icon" aria-hidden="true">${e.icon}</span><span class="alert-row__body"><span class="alert-row__title">${esc(e.title)}</span><span class="alert-row__when">${esc(whenText(e, d.alerts.now))}</span></span></li>`).join('')}</ul>`;
  return card('Pozeba in vročina', '🌡️', `${body}<p class="agro-note">Temperatura zraka na 2 m ni temperatura ob tleh ali na rastlini; ob jasni, mirni noči je ob tleh lahko precej hladneje. Napoved za Rakitovec ne velja za mrazišča in druge mikrolokacije. Lastni izračun, ne uradno opozorilo; <a class="inline-link" href="./forecast.html#sec-alerts">podrobnosti</a>.</p>`, `${src('calc')} ${src('model')}`);
}

function gddCard(v) {
  const s = v.season;
  const opts = AGRO.gddBases.map((b) => `<option value="${b}" ${b === gddBase ? 'selected' : ''}>${b} °C</option>`).join('');
  return card('Temperaturne vsote', '📈', `<p class="agro-big">${f0(v.gdd.total)} °C·d<span class="agro-big__lbl"> od 1. 1. (GDD, baza <select id="agro-base" aria-label="Bazna temperatura">${opts}</select>)</span></p>
    <p class="agro-line">Dnevi s pozebo (Tmin &lt; 0 °C): <strong>${s.frostDays}</strong>${s.lastFrost ? ` (zadnji ${dShort(s.lastFrost)})` : ''} · vroči dnevi (Tmax ≥ ${AGRO.hotDayTmax} °C): <strong>${s.hotDays}</strong></p>
    <p class="agro-line">Ekstremi: najnižja ${s.minT ? `${f1(s.minT.value)} °C (${dShort(s.minT.key)})` : '–'} · najvišja ${s.maxT ? `${f1(s.maxT.value)} °C (${dShort(s.maxT.key)})` : '–'}</p>
    <p class="agro-note">Metoda: ${GDD_METHOD}, brez zgornje omejitve. Dnevi brez temperature (${v.gdd.missing}) niso všteti. Podatki od 1. 1. do včeraj; primerjava s preteklimi leti in rastne faze pridejo pozneje.</p>`, `${src('calc')} ${src('reanalysis')}`);
}

/* ——— grafi ——— */
function waterChart() {
  const el = document.getElementById('agro-water-chart');
  if (!el || !window.Chart || !data) return;
  const { days, todayKey, jan1 } = data;
  const from = chartDays === 0 ? jan1 : addDays(todayKey, -(chartDays - 1));
  const to = addDays(todayKey, 7);
  const w = days.filter((x) => x.key >= from && x.key <= to);
  const cum = cumulativeBalance(days, from, data.yesterday);
  const cumBy = new Map(cum.map((c) => [c.key, c.value]));
  const labels = w.map((x) => dShort(x.key));
  const faded = (c) => w.map((x) => (x.future || x.key === todayKey ? c.replace(/[\d.]+\)$/, '0.35)') : c));
  charts.water?.destroy();
  charts.water = new window.Chart(el, {
    data: {
      labels,
      datasets: [
        { type: 'bar', label: 'Padavine (mm)', data: w.map((x) => x.p), backgroundColor: faded('rgba(56,189,248,0.85)'), yAxisID: 'y', order: 3 },
        { type: 'line', label: 'ET₀ (mm)', data: w.map((x) => x.et0), borderColor: '#f59e0b', borderWidth: 1.6, pointRadius: 0, tension: 0.25, yAxisID: 'y', order: 2 },
        { type: 'line', label: 'Kumulativna bilanca (mm)', data: w.map((x) => (cumBy.has(x.key) ? cumBy.get(x.key) : null)), borderColor: '#4ade80', borderWidth: 2.4, pointRadius: 0, tension: 0.2, yAxisID: 'y2', order: 1 },
      ],
    },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, maxTicksLimit: 8, font: { size: 10 } }, grid: { color: CHART.grid } },
        y: { position: 'left', title: { display: true, text: 'mm/dan', color: CHART.text }, ticks: { color: CHART.text }, grid: { color: CHART.grid }, beginAtZero: true },
        y2: { position: 'right', title: { display: true, text: 'kumulativno (mm)', color: CHART.text }, ticks: { color: CHART.text }, grid: { display: false } },
      },
      plugins: { legend: { labels: { color: CHART.text, boxWidth: 10, font: { size: 11 } } } },
    }),
  });
}

function soilChart() {
  const el = document.getElementById('agro-soil-chart');
  if (!el || !window.Chart || !data?.forecast) return;
  const { times, hours } = data.forecast;
  const idx = times.map((_, i) => i).filter((i) => i % 6 === 0);
  const colors = ['#fde68a', '#fbbf24', '#f59e0b', '#38bdf8', '#818cf8'];
  charts.soil?.destroy();
  charts.soil = new window.Chart(el, {
    type: 'line',
    data: {
      labels: idx.map((i) => new Date(times[i]).toLocaleDateString('sl-SI', { timeZone: TZ, day: 'numeric', month: 'numeric' })),
      datasets: AGRO.soilMoisture.map((s, k) => ({ label: s.label, data: idx.map((i) => hours[s.key]?.[i] ?? null), borderColor: colors[k], borderWidth: 1.6, pointRadius: 0, tension: 0.25 })),
    },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, maxTicksLimit: 8, font: { size: 10 } }, grid: { color: CHART.grid } },
        y: { title: { display: true, text: 'm³/m³ (model)', color: CHART.text }, ticks: { color: CHART.text }, grid: { color: CHART.grid } },
      },
      plugins: { legend: { labels: { color: CHART.text, boxWidth: 10, font: { size: 11 } } } },
    }),
  });
}

/* ——— Pregled noči (9B-3) ——— */
const COOLING = { radiative: 'sevalno (jasno, mirno)', advective: 'vetrovno (dotok hladnega zraka)', unclear: 'nedoločeno' };
function nightCard(d) {
  const nights = frostNights(d.hourlyModels, d.now);
  const dayName = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', month: 'numeric' });
  const t = (v) => (v == null ? '–' : `${f1(v)} °C`);
  const items = nights.map((n) => {
    const title = `Noč ${dayName(n.key)} → ${dayName(addDays(n.key, 1))}`;
    if (n.status !== 'ok') return `<li class="agro-night"><h4 class="agro-night__title">${title}</h4><p class="muted">Ni ocene (premalo podatkov). To ne pomeni, da pozebe ne bo.</p></li>`;
    const cls = n.tmin < 0 ? ' agro-night--frost' : n.ground != null && n.ground < 0 ? ' agro-night--ground' : '';
    const range = n.models > 1 ? ` <span class="muted">(modeli ${f1(n.tminLo)} do ${f1(n.tminHi)})</span>` : '';
    const dew = n.dew == null ? '–' : `${f1(n.dew)} °C${n.dew < 0 ? ' (pod lediščem: verjetnejša slana kot rosa)' : ''}`;
    return `<li class="agro-night${cls}"><h4 class="agro-night__title">${title}</h4>
      <p class="agro-night__min"><strong>${t(n.tmin)}</strong> na 2 m${range}</p>
      <dl class="agro-night__dl">
        <dt>Ocena pri tleh</dt><dd>${t(n.ground)}</dd>
        <dt>Najhladneje ob</dt><dd>${clock(n.at)}</dd>
        <dt>Pod 0 °C (2 m)</dt><dd>${n.hoursBelow0} h</dd>
        <dt>Rosišče</dt><dd>${dew}</dd>
        <dt>Oblačnost, veter</dt><dd>${n.cloud == null ? '–' : `${f0(n.cloud)} %`}, ${n.wind == null ? '–' : `${f0(n.wind)} km/h`}</dd>
        <dt>Ohlajanje</dt><dd>${COOLING[n.type]}</dd>
        <dt>Ujemanje modelov</dt><dd>${n.below0}/${n.models} pod 0 °C na 2 m${n.groundModels ? `, ${n.groundBelow0}/${n.groundModels} pri tleh` : ''}</dd>
      </dl></li>`;
  }).join('');
  const season = frostAlertSeason(nights[0].key) ? '' : ' Zdaj je <strong>zunaj sezone opozoril o pozebi</strong> (marec–maj, oktober), zato opozorila zanjo ne sprožimo, pregled noči pa velja vse leto.';
  return card('Pregled noči', '🌙', `<ul class="agro-nights">${items}</ul>
    <p class="agro-note">Okno noči 18.00–9.00; vrednosti so mediana modelov. Ocena pri tleh = T na 2 m − 2,5 °C ob jasnem in mirnem vremenu, sicer − 0,5 °C (groba ocena). Tip ohlajanja je poenostavljena razlaga, ne diagnoza. V mraziščih in dolinah je lahko precej hladneje. Pragov škode po kulturah ne podajamo.${season}</p>`, `${src('model')} ${src('calc')}`);
}

/* ——— plošče ——— */
function overviewHtml(v, d) {
  return `<section class="card agro-card agro-brief-card"><div class="card__head"><span class="card__icon" aria-hidden="true">🌾</span><div><h3 class="card__title">Agrometeorološki povzetek</h3><p class="card__desc">samodejno iz podatkov · ${src('calc')}</p></div></div><div class="agro-body">${briefHtml(v, d)}</div></section>
    ${nightCard(d)}
    <div class="agro-grid">${rainCard(v)}${waterCard(v)}${soilCard(v)}${frostHeatCard(v, d)}${gddCard(v)}</div>`;
}

function soilWaterHtml(v, d) {
  const mon = v.monthly.map((m) => `<tr><th scope="row">${MONTHS[Number(m.month.slice(5)) - 1]}${m.partial ? ' (do včeraj)' : ''}</th><td>${m.enough ? `${f0(m.p)} mm` : '–'}</td><td>${m.enough ? `${f0(m.et0)} mm` : '–'}</td><td>${m.enough ? `<strong class="${m.balance < 0 ? 'agro-neg' : 'agro-pos'}">${sgn(m.balance)} mm</strong>` : '<span class="muted">premalo podatkov</span>'}</td></tr>`).join('');
  const per = v.periods.map((p) => `<tr><th scope="row">${p.n} dni</th><td>${p.wb.enough ? `${f0(p.wb.p)} mm` : '–'}</td><td>${p.wb.enough ? `${f0(p.wb.et0)} mm` : '–'}</td><td>${p.wb.enough ? `<strong class="${p.wb.balance < 0 ? 'agro-neg' : 'agro-pos'}">${sgn(p.wb.balance)} mm</strong>` : '<span class="muted">premalo podatkov</span>'}</td></tr>`).join('');
  const btn = (n, l) => `<button type="button" class="fw-toggle__btn" data-agro-days="${n}" aria-pressed="${n === chartDays}">${l}</button>`;
  return `<div class="agro-grid">${soilCard(v)}${waterCard(v)}</div>
    ${irrigationCard()}
    <section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">📊</span><div><h3 class="card__title">Padavine, ET₀ in kumulativna bilanca</h3><p class="card__desc">${src('station')} ${src('reanalysis')} ${src('model')} · svetlejši stolpci = danes in napoved</p></div></div>
      <div class="agro-body"><div class="fw-toggle" role="group" aria-label="Obdobje">${btn(30, '30 dni')}${btn(90, '90 dni')}${btn(0, 'od 1. 1.')}</div>
      <div class="agro-chart"><canvas id="agro-water-chart" role="img" aria-label="Dnevne padavine, evapotranspiracija in kumulativna vodna bilanca"></canvas></div></div></section>
    <section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">🧮</span><div><h3 class="card__title">Bilance po obdobjih</h3><p class="card__desc">${src('calc')}</p></div></div><div class="agro-body">
      <table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>Padavine</th><th>ET₀</th><th>P − ET₀</th></tr></thead><tbody>${per}</tbody></table>
      <h4 class="agro-h">Mesečne bilance (letos)</h4>
      <table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>Padavine</th><th>ET₀</th><th>P − ET₀</th></tr></thead><tbody>${mon}</tbody></table></div></section>
    <section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">🌍</span><div><h3 class="card__title">Vlažnost tal po plasteh (model)</h3><p class="card__desc">${src('model')} · 14 dni nazaj in napoved</p></div></div><div class="agro-body"><div class="agro-chart"><canvas id="agro-soil-chart" role="img" aria-label="Modelska vlažnost tal po plasteh"></canvas></div></div></section>
    <details class="fw-details"><summary>Metodologija in omejitve</summary><div class="fw-note agro-method">
      <p><strong>Viri:</strong> meritve padavin postaje IKOPER43 (dežemer, Google Sheets; dan velja za popoln pri ≥ ${AGRO.stationMinReadings} urnih zapisih); reanaliza ERA5 (Open-Meteo Historical API) kot nadomestilo in za ET₀ do včeraj; napoved Open-Meteo za tla, ET₀ in padavine v prihodnje (višina mreže ${d.forecast?.elevation ?? '?'} m).</p>
      <p><strong>Klimatska vodna bilanca</strong> = padavine − referenčna evapotranspiracija ET₀ (FAO-56 Penman–Monteith, kot jo izračuna Open-Meteo). Ni popolna bilanca parcele in ni razglasitev suše. Padavine in ET₀ sta lahko iz različnih virov (označeno).</p>
      <p><strong>Sušno obdobje:</strong> zaporedni dnevi z manj kot ${AGRO.dryDayMm} mm padavin; dan brez podatka prekine štetje.</p>
      <p><strong>Tla:</strong> modelska ocena za mrežno točko, ne za vašo parcelo. Vlažnost prikazujemo v m³/m³ z razponom zadnjih 14 dni; kategorij (suho/vlažno) ne podajamo, ker jih brez lastnosti tal in kulture ni mogoče utemeljeno določiti.</p>
      <p>Potencialna vodna potreba kulture: ETc = Kc · ET₀ (FAO-56), brez kategorij in brez količin namakanja. Pragi pozebe po kulturah in drugi rastlinski moduli še niso vključeni.</p></div></details>`;
}


/* ——— Statistika: SPI / SPEI (9B-1) ——— */
const CLS_COLOR = { xwet: '#2563eb', vwet: '#3b82f6', mwet: '#60a5fa', normal: '#94a3b8', mdry: '#fbbf24', sdry: '#f97316', xdry: '#ef4444' };
const SCALES = [1, 3, 6, 12];

function computeStats(clim) {
  const monthly = monthlyTotals(clim.days);
  const end = lastCompleteMonth(clim.todayKey);
  const cur = {};
  for (const kind of ['spi', 'spei']) cur[kind] = SCALES.map((n) => ({ n, ...indexAt(monthly, end, n, kind) }));
  return { monthly, end, cur };
}
const REASON = { incomplete: 'premalo podatkov v oknu', reference: `premalo let reference (${SPI_REF.minYears})`, fit: 'prileganja ni mogoče izračunati' };
function idxCell(r) {
  if (r.value == null) return `<span class="muted">${REASON[r.reason] ?? 'ni podatka'}</span>`;
  const c = classify(r.value);
  return `<strong style="color:${CLS_COLOR[c.id]}">${r.value >= 0 ? '+' : '−'}${Math.abs(r.value).toFixed(2).replace('.', ',')}</strong> <span class="muted">${c.label}</span>`;
}
function statsHtml(st) {
  const row = (kind) => st.cur[kind].map((r) => `<tr><th scope="row">${r.n} ${r.n === 1 ? 'mesec' : r.n < 5 ? 'meseci' : 'mesecev'}</th><td>${idxCell(r)}</td></tr>`).join('');
  const [y, m] = st.end.split('-').map(Number);
  const legend = CLASSES.map((c) => `<span class="agro-leg"><i style="background:${CLS_COLOR[c.id]}"></i>${c.label}</span>`).join('');
  const btn = (n) => `<button type="button" class="fw-toggle__btn" data-spi-scale="${n}" aria-pressed="${n === spiScale}">${n} ${n === 1 ? 'mesec' : n < 5 ? 'meseci' : 'mesecev'}</button>`;
  return `<p class="agro-status">Zadnji popoln mesec: ${MONTHS[m - 1]} ${y}. Referenčno obdobje ${SPI_REF.from}–${SPI_REF.to}.</p>
    <div class="agro-grid">
      <section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">🌧️</span><div><h3 class="card__title">SPI – standardizirani indeks padavin</h3><p class="card__desc">${src('reanalysis')} ${src('calc')}</p></div></div><div class="agro-body"><table class="agro-tbl"><tbody>${row('spi')}</tbody></table></div></section>
      <section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">💧</span><div><h3 class="card__title">SPEI – indeks padavin in evapotranspiracije</h3><p class="card__desc">${src('reanalysis')} ${src('calc')}</p></div></div><div class="agro-body"><table class="agro-tbl"><tbody>${row('spei')}</tbody></table></div></section>
    </div>
    <section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">📉</span><div><h3 class="card__title">Zadnjih 24 mesecev</h3><p class="card__desc">${src('reanalysis')} · mesečni koraki</p></div></div>
      <div class="agro-body"><div class="fw-toggle" role="group" aria-label="Okno">${SCALES.map(btn).join('')}</div>
      <div class="agro-chart"><canvas id="agro-spi-chart" role="img" aria-label="SPI in SPEI zadnjih 24 mesecev"></canvas></div>
      <div class="agro-legend">${legend}</div></div></section>
    <details class="fw-details" open><summary>Kako brati</summary><div class="fw-note agro-method">
      <p><strong>To ni uradna razglasitev suše.</strong> Indeksa sta izračunana iz <strong>reanalize ERA5</strong> za mrežno točko (547 m), ne iz meritev postaje, in kažeta odstopanje od obdobja ${SPI_REF.from}–${SPI_REF.to}. Reanaliza na Krasu podcenjuje padavine, zato je indeks relativen glede na ERA5, ne na lokalno klimo parcele.</p>
      <p><strong>SPI</strong> (McKee idr. 1993): kumulativne padavine v oknu, prilagojena gama porazdelitev za vsak koledarski mesec. <strong>SPEI</strong> (Vicente-Serrano idr. 2010): enako nad razliko P − ET₀ z log-logistično porazdelitvijo; upošteva tudi izhlapevanje. Razredi: ≥ 2 skrajno vlažno, 1,5–1,99 zelo vlažno, 1–1,49 zmerno vlažno, od −0,99 do 0,99 približno običajno, od −1 do −1,49 zmerno suho, od −1,5 do −1,99 zelo suho, ≤ −2 skrajno suho.</p>
      <p>Računa se samo za popolne mesece (do konca prejšnjega meseca) in samo ob najmanj ${SPI_REF.minYears} letih reference. Uradne informacije o suši: <a class="inline-link" href="https://meteo.arso.gov.si/met/sl/agromet/" target="_blank" rel="noopener">ARSO</a>.</p></div></details>`;
}
function spiChart() {
  const el = document.getElementById('agro-spi-chart');
  if (!el || !window.Chart || !stats) return;
  const spi = indexSeries(stats.monthly, stats.end, spiScale, 'spi', 24);
  const spei = indexSeries(stats.monthly, stats.end, spiScale, 'spei', 24);
  const lab = (k) => `${Number(k.slice(5))}/${k.slice(2, 4)}`;
  charts.spi?.destroy();
  charts.spi = new window.Chart(el, {
    data: {
      labels: spi.map((x) => lab(x.key)),
      datasets: [
        { type: 'bar', label: `SPI-${spiScale}`, data: spi.map((x) => x.value), backgroundColor: spi.map((x) => (x.value == null ? 'transparent' : CLS_COLOR[classify(x.value).id])), order: 2 },
        { type: 'line', label: `SPEI-${spiScale}`, data: spei.map((x) => x.value), borderColor: '#f8fafc', borderWidth: 1.8, pointRadius: 2, tension: 0.2, order: 1 },
      ],
    },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: CHART.grid } },
        y: { title: { display: true, text: 'standardizirana vrednost', color: CHART.text }, ticks: { color: CHART.text }, grid: { color: CHART.grid }, suggestedMin: -2.5, suggestedMax: 2.5 },
      },
      plugins: { legend: { labels: { color: CHART.text, boxWidth: 10, font: { size: 11 } } } },
    }),
  });
}
async function loadStats(force = false) {
  const panel = document.querySelector('[data-agro-panel="statistika"]');
  if (!panel) return;
  if (stats && !force) { spiChart(); return; }
  if (statsPending) return;
  statsPending = true;
  try {
    const clim = await loadAgroClimate({ force });
    stats = computeStats(clim);
    panel.innerHTML = statsHtml(stats);
    panel.querySelectorAll('[data-spi-scale]').forEach((b) => b.addEventListener('click', () => {
      spiScale = Number(b.dataset.spiScale);
      panel.querySelectorAll('[data-spi-scale]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      spiChart();
    }));
    spiChart();
  } catch (err) {
    panel.innerHTML = `<p class="verif-msg">Dolge zgodovinske vrste (od 1991) ni mogoče naložiti (${esc(err.message)}). SPI/SPEI zato nista prikazana; to ne pomeni, da suše ni.</p>`;
  } finally { statsPending = false; }
}

/* ——— Potencialna vodna potreba kulture (9B-2) ——— */
const rng = (o, f = f0) => (Math.abs(o.hi - o.lo) < 0.05 ? f(o.lo) : `${f(o.lo)}–${f(o.hi)}`);
const sgnR = (o) => {
  const one = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}`;
  return Math.abs(o.hi - o.lo) < 0.5 ? one(o.lo) : `${one(o.lo)} do ${one(o.hi)}`;
};
function irrigationBody() {
  const n = cropNeed(data.days, data.todayKey, irrCrop, irrStage || null);
  const kcTxt = n.kc ? (n.kc.known ? f2(n.kc.lo) : `${f2(n.kc.lo)}–${f2(n.kc.hi)} (faza ni izbrana)`) : '–';
  let table;
  if (n.status === 'nodata') table = '<p class="verif-msg">Premalo podatkov o padavinah ali ET₀ za zadnjih 7 dni. Potrebe ni mogoče oceniti; to ne pomeni, da je majhna.</p>';
  else {
    const row = (lbl, w, fut) => `<tr><th scope="row">${lbl}</th><td>${w.enough ? `${rng(w.etc)} mm` : '–'}</td><td>${w.enough ? `${f0(w.p)} mm${fut ? ' (model)' : ''}` : '–'}</td><td>${w.enough ? `<strong class="${w.d.hi < 0 ? 'agro-pos' : 'agro-neg'}">${sgnR(w.d)} mm</strong>` : '<span class="muted">premalo podatkov</span>'}</td></tr>`;
    table = `<table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>ETc</th><th>Padavine</th><th>ETc − P</th></tr></thead><tbody>${row('7 dni nazaj', n.past7, false)}${row('14 dni nazaj', n.past14, false)}${row('7 dni naprej', n.next7, true)}</tbody></table>
      <p class="agro-line">Dnevna potencialna potreba (7 dni nazaj): <strong>${n.past7.enough ? `${rng({ lo: n.past7.etc.lo / n.past7.have, hi: n.past7.etc.hi / n.past7.have }, f1)} mm/dan` : '–'}</strong> · ET₀ ${n.past7.enough ? f0(n.past7.et0) : '–'} mm</p>`;
  }
  return `<div class="agro-form"><label>Kultura <select id="agro-crop">${CROPS.map((c) => `<option value="${c.id}" ${c.id === irrCrop ? 'selected' : ''}>${c.label}</option>`).join('')}${CROPS_NO_SOURCE.map((c) => `<option value="${c.id}" disabled>${c.label} (ni v viru)</option>`).join('')}</select></label>
    <label>Faza rasti <select id="agro-stage"><option value="">ni izbrana (razpon)</option>${STAGES.map((st) => `<option value="${st.id}" ${st.id === irrStage ? 'selected' : ''}>${st.label}</option>`).join('')}</select></label></div>
    <p class="agro-line">Kc: <strong>${kcTxt}</strong>${n.crop?.note ? ` <span class="muted">(${esc(n.crop.note)})</span>` : ''}</p>${table}
    <p class="agro-note">Kategorije potrebe (majhna/zmerna/povečana) <strong>niso opredeljene</strong>, ker za to ni citiranega vira; prikazane so le številke. ETc je potencialna poraba vode kulture v standardnih razmerah, <strong>ne priporočilo za namakanje</strong>: količine v mm za parcelo ni mogoče podati brez tal, korenin, zaloge vode in učinkovitosti namakanja. Faze rasti ne določamo po datumu; izbereš jo sam. Prikaz ne preverja, ali je kultura zdaj v rasti (pozimi je vrednost zgolj računska). Padavine so surove (odtok in prestrezanje nista upoštevana). Kc: ${KC_SOURCE}, za subhumidno podnebje; v vetrovnih in sušnih razmerah (burja) je dejanska poraba lahko višja. Napoved je modelska.</p>`;
}
function irrigationCard() {
  return card('Potencialna vodna potreba kulture', '🥕', `<div id="agro-irr">${irrigationBody()}</div>`, `${src('calc')} ${src('station')} ${src('reanalysis')} ${src('model')}`);
}
function bindIrrigation(root) {
  const host = root.querySelector('#agro-irr');
  if (!host) return;
  const rebind = () => {
    host.querySelector('#agro-crop')?.addEventListener('change', (e) => { irrCrop = e.target.value; host.innerHTML = irrigationBody(); rebind(); });
    host.querySelector('#agro-stage')?.addEventListener('change', (e) => { irrStage = e.target.value; host.innerHTML = irrigationBody(); rebind(); });
  };
  rebind();
}

function statusHtml(d) {
  const errs = Object.entries(d.errors ?? {});
  const stale = Date.now() - d.fetchedAt > AGRO.staleAfterMin * 60_000;
  const parts = [`Napoved ${clock(d.fetchedAt)}`];
  if (stale) parts.push('<strong>zastarelo</strong>');
  if (d.errors.forecast) parts.push(`napoved tal ni na voljo (${esc(d.errors.forecast)})`);
  if (d.errors.archive) parts.push('zgodovina (ERA5) ni na voljo – daljša obdobja so omejena');
  if (d.errors.station) parts.push('meritve postaje niso dostopne – padavine so iz reanalize');
  return `<p class="agro-status${errs.length || stale ? ' agro-status--warn' : ''}">${parts.join(' · ')}</p>`;
}

function render() {
  const root = document.getElementById('agro-root');
  if (!root || !data) return;
  view = compute(data);
  stats = null; charts.spi?.destroy();
  root.innerHTML = `${statusHtml(data)}
    <div data-agro-panel="pregled">${overviewHtml(view, data)}</div>
    <div data-agro-panel="tla" hidden>${soilWaterHtml(view, data)}</div>
    <div data-agro-panel="oljka" hidden>${oliveHtml(data)}</div>
    <div data-agro-panel="vinograd" hidden></div>
    <div data-agro-panel="statistika" hidden><p class="forecast-loading">Nalagam podatke od 1990…</p></div>`;
  const show = (name) => {
    root.querySelectorAll('[data-agro-panel]').forEach((p) => { p.hidden = p.dataset.agroPanel !== name; });
    document.querySelectorAll('[data-agro-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.agroTab === name)));
    if (name === 'tla') { waterChart(); soilChart(); }
    if (name === 'statistika') loadStats();
    const vine = root.querySelector('[data-agro-panel="vinograd"]');
    if (name === 'vinograd' && !vine.hasChildNodes()) mountVine(vine, data);
  };
  document.querySelectorAll('[data-agro-tab]').forEach((b) => { b.onclick = () => show(b.dataset.agroTab); });
  root.querySelector('#agro-base')?.addEventListener('change', (e) => { gddBase = Number(e.target.value); const keep = document.querySelector('[data-agro-tab][aria-selected="true"]')?.dataset.agroTab ?? 'pregled'; render(); show(keep); });
  root.querySelectorAll('[data-agro-days]').forEach((b) => b.addEventListener('click', () => { chartDays = Number(b.dataset.agroDays); root.querySelectorAll('[data-agro-days]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); waterChart(); }));
  bindIrrigation(root);
  const cur = document.querySelector('[data-agro-tab][aria-selected="true"]')?.dataset.agroTab ?? 'pregled';
  show(cur);
}

export async function initAgro({ force = false } = {}) {
  const root = document.getElementById('agro-root');
  if (!root) return;
  try {
    data = await loadAgro({ force });
    render();
  } catch (err) {
    root.innerHTML = `<p class="verif-msg">Agrometeoroloških podatkov ni mogoče naložiti (${esc(err.message)}). Osnovni portal deluje; poskusite znova pozneje. To ne pomeni, da so razmere ugodne.</p>`;
  }
}
