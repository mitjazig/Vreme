/**
 * UI »Podrobna statistika modelov« – lazy: podatki se naložijo šele ob odprtju razdelka.
 * Vse se računa v brskalniku; podatki se hranijo samo v pomnilniku (brez trajnega shranjevanja).
 */
import { FORECAST_MODELS, fetchPreviousRunsHourly } from './forecast.js';
import { fetchReadingsRange } from './sheets.js';
import { CHART, baseChartOptions } from './chart-theme.js';
import {
  VARIABLES, bucketObservations, pairSeries, commonPairs, computeStats,
  rankModels, dailyAggregate, summarize, MIN_COMPARISONS, MIN_COVERAGE,
} from './verification.js';

const TZ = 'Europe/Ljubljana';
const DAY = 86_400_000;
const PERIODS = [7, 30, 90, 365];
const HORIZONS = [24, 48, 72, 168];
const MODEL_COLOR = { ecmwf_ifs025: '#38bdf8', icon_seamless: '#34d399', gfs_seamless: '#f59e0b' };
const NAMES = Object.fromEntries(FORECAST_MODELS.map((m) => [m.id, m.short]));
const FULL_NAMES = Object.fromEntries(FORECAST_MODELS.map((m) => [m.id, m.name]));
const VAR = VARIABLES.temp;

const state = { period: 30, horizon: 24 };
const cache = new Map(); // days → Promise<data>  (samo v pomnilniku)
let charts = [];

const fmt1 = (v) => (v == null ? '—' : v.toFixed(1).replace('.', ','));
const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)} %`);
const dayLbl = (t) => new Date(t).toLocaleDateString('sl-SI', { timeZone: TZ, day: 'numeric', month: 'numeric' });
const hourLbl = (t) => new Date(t).toLocaleString('sl-SI', { timeZone: TZ, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Meritve postaje za [start, end) – po koledarskih letih (vsako leto ima svoj list). */
async function fetchObservations(start, end) {
  const out = [];
  const y0 = new Date(start).getFullYear();
  const y1 = new Date(end - 1).getFullYear();
  for (let y = y0; y <= y1; y++) {
    const a = new Date(Math.max(start, new Date(y, 0, 1).getTime()));
    const b = new Date(Math.min(end, new Date(y + 1, 0, 1).getTime()));
    out.push(...await fetchReadingsRange(a, b, y));
  }
  return bucketObservations(out, VAR.obs);
}

/** Podatki za obdobje; ponovna uporaba večjega že naloženega obdobja, brez podvojenih zahtevkov. */
function loadData(days) {
  for (const [d, p] of cache) {
    if (d >= days) return p;
  }
  const p = (async () => {
    const fc = await fetchPreviousRunsHourly(days);
    let obs = null;
    let obsError = null;
    try {
      obs = await fetchObservations(fc.start, fc.end);
    } catch (e) {
      obsError = e.message;
    }
    return { days, ...fc, obs, obsError };
  })();
  cache.set(days, p);
  p.catch(() => cache.delete(days));
  return p;
}

function destroyCharts() {
  charts.forEach((c) => c.destroy());
  charts = [];
}

function compute(data) {
  const tEnd = data.end;
  const tStart = tEnd - state.period * DAY;
  const possible = state.period * 24;
  const pairsByModel = {};
  for (const m of FORECAST_MODELS) {
    const s = data.series[m.id]?.[state.horizon];
    pairsByModel[m.id] = s ? pairSeries(data.obs, s).filter((p) => p.t >= tStart) : [];
  }
  const { common, excluded, hours } = commonPairs(pairsByModel);
  const stats = {};
  for (const id of Object.keys(common)) stats[id] = computeStats(common[id], possible, VAR.tolerances);
  const rank = rankModels(stats);
  return { common, excluded, hours, stats, rank, possible, tStart, tEnd };
}

function leaderboard(r) {
  if (!r.rank.rows.length) return '';
  const max = Math.max(...r.rank.rows.map((x) => x.mae), 0.1);
  return `<ol class="verif-rank">${r.rank.rows.map((row, i) => `
    <li class="${row.id === r.rank.best ? 'is-best' : ''}">
      <span class="verif-rank__pos">${r.rank.enough ? i + 1 : '·'}</span>
      <span class="verif-rank__name">${NAMES[row.id]}${row.id === r.rank.best ? ' <em>najboljši</em>' : ''}</span>
      <span class="verif-rank__bar"><i style="width:${Math.max(4, (row.mae / max) * 100)}%;background:${MODEL_COLOR[row.id]}"></i></span>
      <span class="verif-rank__val">${fmt1(row.mae)} °C</span>
    </li>`).join('')}</ol>`;
}

function table(r) {
  const rows = r.rank.rows.map((x) => `<tr>
    <th scope="row">${NAMES[x.id]}</th><td>${fmt1(x.mae)}</td><td>${fmt1(x.rmse)}</td>
    <td>${x.bias > 0 ? '+' : ''}${fmt1(x.bias)}</td><td>${fmt1(x.maxAbs)}</td>
    <td>${pct(x.within[0])}</td><td>${pct(x.within[1])}</td><td>${x.n}</td><td>${pct(x.coverage)}</td></tr>`).join('');
  const missing = r.excluded.map((id) => `<tr class="is-missing"><th scope="row">${NAMES[id]}</th><td colspan="8">ni podatkov za ta horizont</td></tr>`).join('');
  return `<div class="verif-table-wrap"><table class="verif-table">
    <caption class="sr-only">Statistika natančnosti modelov, temperatura</caption>
    <thead><tr><th scope="col">Model</th><th scope="col">MAE °C</th><th scope="col">RMSE °C</th><th scope="col">Bias °C</th>
    <th scope="col">Maks. °C</th><th scope="col">±1 °C</th><th scope="col">±2 °C</th><th scope="col">n</th><th scope="col">Pokritost</th></tr></thead>
    <tbody>${rows}${missing}</tbody></table></div>`;
}

function drawCharts(root, r) {
  destroyCharts();
  if (typeof Chart === 'undefined' || !r.rank.rows.length) return;
  const ids = r.rank.rows.map((x) => x.id);
  const hourly = state.period <= 7;
  const first = r.common[ids[0]];

  let labels;
  let obsData;
  const fcData = {};
  if (hourly) {
    labels = first.map((p) => hourLbl(p.t));
    obsData = first.map((p) => p.obs);
    for (const id of ids) fcData[id] = r.common[id].map((p) => p.fc);
  } else {
    const days = dailyAggregate(r.common);
    labels = days.map((d) => dayLbl(new Date(`${d.day}T12:00:00`).getTime()));
    obsData = days.map((d) => d.obs);
    for (const id of ids) fcData[id] = days.map((d) => d.fc[id] ?? null);
  }
  const days = dailyAggregate(r.common);
  const errLabels = days.map((d) => dayLbl(new Date(`${d.day}T12:00:00`).getTime()));

  const c1 = root.querySelector('#verif-chart-fc');
  const c2 = root.querySelector('#verif-chart-err');
  const line = (label, data, color, extra = {}) => ({
    label, data, borderColor: color, backgroundColor: color, pointRadius: 0, borderWidth: 2, tension: 0.2, spanGaps: true, ...extra,
  });
  charts.push(new Chart(c1, {
    type: 'line',
    data: {
      labels,
      datasets: [
        line('Postaja', obsData, '#e2e8f0', { borderWidth: 2.5 }),
        ...ids.map((id) => line(NAMES[id], fcData[id], MODEL_COLOR[id], { borderDash: [5, 3] })),
      ],
    },
    options: baseChartOptions({
      plugins: { ...baseChartOptions().plugins, tooltip: { ...baseChartOptions().plugins.tooltip, callbacks: { label: (c) => `${c.dataset.label}: ${fmt1(c.parsed.y)} °C` } } },
    }),
  }));
  charts.push(new Chart(c2, {
    type: 'bar',
    data: {
      labels: errLabels,
      datasets: ids.map((id) => ({
        label: NAMES[id], data: days.map((d) => d.err[id] ?? null), backgroundColor: MODEL_COLOR[id], borderRadius: 2,
      })),
    },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, maxTicksLimit: 10, font: { size: 10 } }, grid: { display: false }, border: { display: false } },
        y: { title: { display: true, text: 'napoved − meritev (°C)', color: CHART.text, font: { size: 10 } }, ticks: { color: CHART.text, font: { size: 10 } }, grid: { color: CHART.grid }, border: { display: false } },
      },
      plugins: { ...baseChartOptions().plugins, tooltip: { ...baseChartOptions().plugins.tooltip, callbacks: { label: (c) => `${c.dataset.label}: ${c.parsed.y > 0 ? '+' : ''}${fmt1(c.parsed.y)} °C` } } },
    }),
  }));
}

function controls() {
  const seg = (arr, cur, key, lbl) => `<div class="verif-seg" role="group" aria-label="${lbl}">${arr.map((v) => `
    <button type="button" class="verif-seg__btn${v === cur ? ' is-active' : ''}" data-${key}="${v}" aria-pressed="${v === cur}">${key === 'period' ? `${v} dni` : (v === 168 ? '7 dni' : `${v} h`)}</button>`).join('')}</div>`;
  return `<div class="verif-controls">
    <div><span class="verif-controls__lbl">Obdobje</span>${seg(PERIODS, state.period, 'period', 'Obdobje')}</div>
    <div><span class="verif-controls__lbl">Horizont napovedi</span>${seg(HORIZONS, state.horizon, 'horizon', 'Časovni horizont napovedi')}</div>
  </div>`;
}

function methodology() {
  return `<details class="verif-method"><summary>Metodologija in omejitve</summary>
    <ul>
      <li><strong>Referenca:</strong> meritve postaje IKOPER43 (Google Sheets, urno povprečje meritev znotraj ±30 min od polne ure). To so dejanske meritve postaje, ne ponovna analiza (ERA5).</li>
      <li><strong>Napovedi:</strong> Open-Meteo Previous Runs (${Object.values(FULL_NAMES).join(', ')}). »Horizont N« pomeni napoved iz zagona približno N dni prej – ni točno N×24 h.</li>
      <li><strong>Napaka</strong> = napoved − meritev. MAE: povprečna absolutna napaka; RMSE: kvadratni koren povprečja kvadratov (kaznuje velike napake); Bias: povprečna napaka s predznakom; Maks.: največja absolutna napaka; ±1 °C / ±2 °C: delež napovedi znotraj tolerance.</li>
      <li><strong>Enak nabor:</strong> vsi modeli se primerjajo na istih urah, kjer obstajata meritev in napoved vseh modelov. Pokritost = skupne ure / vse ure v obdobju.</li>
      <li><strong>Najboljši model</strong> se razglasi le ob ≥ ${MIN_COMPARISONS} skupnih primerjavah in ≥ ${Math.round(MIN_COVERAGE * 100)} % pokritosti ter razliki v MAE ≥ 0,05 °C.</li>
      <li><strong>Omejitve:</strong> model je točkovna napoved za mrežo (višina 547 m), postaja pa je izpostavljena lokalnim vplivom (relief, inverzije), ki pripomorejo k biasu. ICON za 7-dnevni horizont ne ponuja preteklih napovedi.</li>
      <li>Čas se primerja v UTC, prikaz je v Europe/Ljubljana. Podatki se ne shranjujejo trajno.</li>
    </ul></details>`;
}

function render(root, data) {
  const body = root.querySelector('.verif-body');
  if (data.obsError || !data.obs) {
    body.innerHTML = `${controls()}<p class="verif-msg">Meritve postaje trenutno niso dostopne (${data.obsError ?? 'ni podatkov'}), zato primerjave ni mogoče izračunati. ERA5 ni nadomestilo za meritve postaje.</p>${methodology()}`;
    return;
  }
  const r = compute(data);
  const sourceLine = `<p class="verif-source"><span class="src-tag src-tag--meas">izmerjeno</span> IKOPER43 (Google Sheets) · <span class="src-tag src-tag--fc">napoved</span> Open-Meteo Previous Runs · <span class="src-tag src-tag--calc">izračun</span> statistika v brskalniku · ${dayLbl(r.tStart)} – ${dayLbl(r.tEnd - 90 * 60_000)} · skupnih primerjav: <strong>${r.hours}</strong> od ${r.possible} ur (${pct(r.possible ? r.hours / r.possible : 0)})</p>`;
  const summary = summarize({ rank: r.rank, names: NAMES, horizonH: state.horizon, days: state.period, unit: '°C' });
  const empty = !r.rank.rows.length;
  body.innerHTML = `${controls()}
    <p class="verif-summary">${summary}</p>
    ${leaderboard(r)}
    ${empty ? '' : `<div class="verif-chart"><h4>Napoved in meritev (${state.period <= 7 ? 'urno' : 'dnevno povprečje'})</h4><div class="verif-chart__box"><canvas id="verif-chart-fc" aria-label="Graf napovedi modelov in meritev postaje"></canvas></div></div>
    <div class="verif-chart"><h4>Dnevno odstopanje (napoved − meritev)</h4><div class="verif-chart__box"><canvas id="verif-chart-err" aria-label="Graf dnevnih odstopanj modelov"></canvas></div></div>
    ${table(r)}`}
    ${sourceLine}
    ${methodology()}`;
  drawCharts(root, r);
}

async function refresh(root) {
  const body = root.querySelector('.verif-body');
  body.setAttribute('aria-busy', 'true');
  if (!body.firstElementChild) body.innerHTML = '<p class="forecast-loading">Nalagam pretekle napovedi in meritve…</p>';
  else body.querySelectorAll('.verif-seg__btn').forEach((b) => { b.disabled = true; });
  try {
    const data = await loadData(state.period);
    render(root, data);
  } catch (err) {
    body.innerHTML = `${controls()}<p class="verif-msg">Pretekle napovedi niso dostopne (${err.message}). <button type="button" class="verif-retry">Poskusi znova</button></p>`;
  } finally {
    body.removeAttribute('aria-busy');
  }
}

export function initVerification() {
  const root = document.getElementById('verif');
  if (!root) return;
  let started = false;
  root.addEventListener('toggle', () => {
    if (!root.open || started) return;
    started = true;
    refresh(root);
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('verif-retry')) { refresh(root); return; }
    if (b.dataset.period) state.period = Number(b.dataset.period);
    else if (b.dataset.horizon) state.horizon = Number(b.dataset.horizon);
    else return;
    refresh(root);
  });
}
