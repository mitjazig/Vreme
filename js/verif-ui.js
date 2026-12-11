/** Stran »Verifikacija modelov« – dashboard. */
import { PARAMS, HORIZONS, PERIODS, DATA, LIMITS } from './verif-config.js';
import { analyze } from './verif-metrics.js';
import { summarize, explain, aggregate, num, pct, withUnit } from './verif-summary.js';
import { periodRange, loadStation, loadForecasts, clearCache } from './verif-data.js';
import { baseChartOptions, CHART } from './chart-theme.js';

const NAMES = Object.fromEntries(DATA.models.map((m) => [m.id, m.name]));
const COLOR = Object.fromEntries(DATA.models.map((m) => [m.id, m.color]));
const FIELDS = ['temp', 'rh', 'pmsl', 'wind', 'gust', 'dir', 'precip'];
const SOURCES = [{ id: 'prev', label: 'Pretekle napovedi' }, { id: 'archive', label: 'Lasten arhiv' }];
const state = { source: 'prev', period: '30', horizon: 'h48', param: 'temp' };
let charts = [];
let token = 0;

const $ = (id) => document.getElementById(id);
const dayLbl = (k) => `${Number(k.slice(8, 10))}. ${Number(k.slice(5, 7))}.`;
const keyLabel = (k, mode) => {
  if (mode === 'hourOfDay') return `${k} h`;
  if (mode === 'month') return `${Number(k.slice(5, 7))}/${k.slice(2, 4)}`;
  if (mode === 'hour') return new Date(k).toLocaleString('sl-SI', { timeZone: 'Europe/Ljubljana', day: 'numeric', month: 'numeric', hour: '2-digit' });
  return dayLbl(k);
};

const card = (title, body, desc = '') => `<section class="card agro-card"><div class="card__head"><div><h3 class="card__title">${title}</h3>${desc ? `<p class="card__desc">${desc}</p>` : ''}</div></div><div class="agro-body vf-body">${body}</div></section>`;
const chartBox = (id, title) => `<div class="verif-chart"><h4>${title}</h4><div class="verif-chart__box"><canvas id="${id}" role="img" aria-label="${title}"></canvas></div></div>`;
const seg = (key, items) => `<div class="verif-seg" role="group">${items.map((i) => `<button type="button" class="verif-seg__btn${state[key] === i.id ? ' is-active' : ''}" data-${key}="${i.id}" aria-pressed="${state[key] === i.id}">${i.label}</button>`).join('')}</div>`;

function controls() {
  $('vf-controls').innerHTML = `
    <label class="vf-param"><span class="verif-controls__lbl">Parameter</span><select id="vf-param">${Object.entries(PARAMS).map(([id, p]) => `<option value="${id}"${id === state.param ? ' selected' : ''}>${p.label}</option>`).join('')}</select></label>
    <div><span class="verif-controls__lbl">Obdobje</span>${seg('period', PERIODS)}</div>
    <div><span class="verif-controls__lbl">Napoved vnaprej</span>${seg('horizon', HORIZONS)}</div>
    <div><span class="verif-controls__lbl">Vir napovedi</span>${seg('source', SOURCES)}</div>`;
}

/* ---------- deli prikaza ---------- */

function leaderboard(r) {
  const event = r.param === 'rainEvent';
  const rows = r.rank.rows;
  if (!rows.length) return '';
  const max = Math.max(...rows.map((x) => (event ? x.csi : x.mae)), 0.01);
  return `<ol class="verif-rank vf-rank">${rows.map((x, i) => `<li>
    <span class="verif-rank__pos">${r.rank.enough ? i + 1 : '·'}</span>
    <span class="verif-rank__name">${NAMES[x.id]}${x.id === r.rank.best ? ' <em>najboljši</em>' : ''}</span>
    <span class="verif-rank__bar"><i style="width:${Math.max(4, ((event ? x.csi : x.mae) / max) * 100)}%;background:${COLOR[x.id]}"></i></span>
    <span class="verif-rank__val">${event ? `CSI ${num(x.csi, 2)}` : withUnit(r.param, x.mae)}</span></li>`).join('')}</ol>`;
}

function statsTable(r) {
  const p = PARAMS[r.param];
  const ids = Object.keys(r.stats);
  if (!ids.length) return '';
  const signed = (v) => (v == null ? '–' : `${v > 0 ? '+' : ''}${withUnit(r.param, v)}`);
  const cols = p.kind === 'rainEvent'
    ? [['POD (zaznani)', (s) => pct(s.pod)], ['FAR (lažni alarmi)', (s) => pct(s.far)], ['CSI', (s) => num(s.csi, 2)], ['Zadetki', (s) => s.hits], ['Zgrešeni', (s) => s.misses], ['Lažni', (s) => s.falseAlarms]]
    : [['MAE', (s) => withUnit(r.param, s.mae)], ['RMSE', (s) => withUnit(r.param, s.rmse)], [p.kind === 'direction' ? 'Srednji odklon' : 'Bias', (s) => signed(s.bias)], ['Največja napaka', (s) => withUnit(r.param, s.maxAbs)],
      ...p.tolerances.map((t, i) => [`Znotraj ±${num(t, t % 1 ? 1 : 0)}${p.unit === '°' ? '°' : ` ${p.unit}`}`, (s) => pct(s.within[i])])];
  cols.push([r.daily ? 'Dni' : 'Ur', (s) => s.n], ['Pokritost', (s) => pct(s.coverage)]);
  const missing = r.excluded.map((id) => `<tr class="is-missing"><th scope="row">${NAMES[id]}</th><td colspan="${cols.length}">ni podatkov za ta parameter in horizont</td></tr>`).join('');
  return `<div class="verif-table-wrap"><table class="verif-table"><thead><tr><th scope="col">Model</th>${cols.map(([h]) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${ids.map((id) => `<tr><th scope="row">${NAMES[id]}</th>${cols.map(([, f]) => `<td>${f(r.stats[id])}</td>`).join('')}</tr>`).join('')}${missing}</tbody></table></div>`;
}

function overview(results) {
  const rows = Object.entries(results).map(([id, r]) => {
    const a = r.rank.rows[0];
    let who = '<span class="muted">premalo podatkov</span>';
    if (r.rank.enough) who = r.rank.tie ? 'izenačeno' : `<strong style="color:${COLOR[a.id]}">${NAMES[a.id]}</strong>`;
    const score = !a ? '–' : id === 'rainEvent' ? `CSI ${num(a.csi, 2)}` : withUnit(id, a.mae);
    return `<tr><th scope="row"><button type="button" class="vf-link" data-param="${id}">${PARAMS[id].label}${PARAMS[id].note || PARAMS[id].sheltered ? ' ⚠️' : ''}</button></th><td>${who}</td><td>${score}</td><td>${r.count}</td></tr>`;
  }).join('');
  return `<div class="verif-table-wrap"><table class="verif-table vf-overview"><thead><tr><th scope="col">Parameter</th><th scope="col">Najboljši</th><th scope="col">Napaka</th><th scope="col">Primerjav</th></tr></thead><tbody>${rows}</tbody></table></div><p class="verif-source">⚠️ Na rezultat vpliva merilna težava na postaji; podrobnosti po kliku na parameter.</p>`;
}

const warnings = (id) => [
  PARAMS[id].note,
  PARAMS[id].sheltered ? 'Senzor vetra na postaji je v zavetrju (večino časa kaže brezvetrje), modelski veter pa velja za 10 m nad odprtim terenom. Rezultati kažejo predvsem to razliko.' : null,
  PARAMS[id].kind === 'direction' ? `Upoštevane so samo ure z izmerjenim vetrom vsaj ${PARAMS[id].minWind} m/s, zato je pokritost nizka.` : null,
].filter(Boolean).map((t) => `<p class="verif-msg">${t}</p>`).join('');

/* ---------- grafi ---------- */

function line(canvasId, labels, datasets, { bar = false, unit = '' } = {}) {
  const el = $(canvasId);
  if (!el || typeof Chart === 'undefined') return;
  const base = baseChartOptions();
  charts.push(new Chart(el, {
    type: bar ? 'bar' : 'line',
    data: { labels, datasets },
    options: baseChartOptions({
      plugins: { ...base.plugins, tooltip: { ...base.plugins.tooltip, callbacks: { label: (c) => `${c.dataset.label}: ${num(c.parsed.y, 2)} ${unit}` } } },
      scales: { ...base.scales, y: { ...base.scales.y, title: { display: Boolean(unit), text: unit, color: CHART.text, font: { size: 10 } } } },
    }),
  }));
}
const ds = (id, data, extra = {}) => ({ label: NAMES[id], data, borderColor: COLOR[id], backgroundColor: COLOR[id], pointRadius: data.length < 3 ? 3 : 0, borderWidth: 1.8, tension: 0.2, ...extra });
const obsDs = (data, label = 'Postaja') => ({ label, data, borderColor: '#e2e8f0', backgroundColor: '#e2e8f0', pointRadius: data.length < 3 ? 3 : 0, borderWidth: 2.6, tension: 0.2 });

function timeMode(r, days) {
  if (!r.daily && days && days <= 7) return 'hour';
  return days && days <= 120 ? 'day' : 'month';
}

function timeCharts(r, results, days) {
  const p = PARAMS[r.param];
  if (!r.count) return { html: '', draw: [] };
  const html = [];
  const draw = [];
  const mode = timeMode(r, days);
  const per = mode === 'hour' ? 'po urah' : mode === 'day' ? 'po dnevih' : 'po mesecih';
  const direction = p.kind === 'direction';

  if (p.kind !== 'rainEvent') {
    const g = aggregate(r, mode);
    const labels = g.keys.map((k) => keyLabel(k, mode));
    const ids = Object.keys(g.fc);
    if (!direction) {
      html.push(chartBox('vf-c-fc', `Napoved in meritev (${per}${mode === 'hour' ? '' : ', povprečje'})`));
      draw.push(() => line('vf-c-fc', labels, [obsDs(g.obs), ...ids.map((id) => ds(id, g.fc[id]))], { unit: p.unit }));
    }
    const title = direction ? `Povprečna kotna napaka (${per})` : `Napaka skozi čas: napoved − meritev (${per})`;
    html.push(chartBox('vf-c-err', title));
    draw.push(() => line('vf-c-err', labels, ids.map((id) => ds(id, g.err[id])), { unit: p.unit }));
    if (!direction) {
      const byMode = r.daily ? 'month' : 'hourOfDay';
      const b = aggregate(r, byMode);
      html.push(chartBox('vf-c-bias', `Sistematično odstopanje (bias) ${r.daily ? 'po mesecih' : 'po uri dneva'}`));
      draw.push(() => line('vf-c-bias', b.keys.map((k) => keyLabel(k, byMode)), ids.map((id) => ds(id, b.err[id])), { bar: true, unit: p.unit }));
    }
  }
  const sections = [];
  if (html.length) sections.push(card('Grafi', html.join('')));

  if (['temp', 'tmax', 'tmin'].includes(r.param)) {
    const m = days && days <= 120 ? 'day' : 'month';
    const boxes = [['tmax', 'Najvišje dnevne temperature'], ['tmin', 'Najnižje dnevne temperature']].filter(([id]) => results[id].count);
    if (boxes.length) {
      sections.push(card('Dnevni maksimumi in minimumi', boxes.map(([id, t]) => chartBox(`vf-c-${id}`, `${t}${m === 'month' ? ' (mesečno povprečje)' : ''}`)).join('')));
      for (const [id] of boxes) {
        draw.push(() => {
          const g = aggregate(results[id], m);
          line(`vf-c-${id}`, g.keys.map((k) => keyLabel(k, m)), [obsDs(g.obs), ...Object.keys(g.fc).map((x) => ds(x, g.fc[x]))], { unit: '°C' });
        });
      }
    }
  }
  return { html: sections.join(''), draw };
}

/* ---------- risanje strani ---------- */

function destroy() {
  charts.forEach((c) => c.destroy());
  charts = [];
}

async function refresh() {
  const my = ++token;
  const root = $('vf-root');
  controls();
  destroy();
  const period = PERIODS.find((p) => p.id === state.period);
  const long = !period.days || period.days > 90;
  root.innerHTML = `<p class="forecast-loading">Nalagam napovedi in meritve…${long ? ' Pri dolgih obdobjih lahko traja do ene minute.' : ''}</p>`;
  const horizon = HORIZONS.find((h) => h.id === state.horizon);
  const range = periodRange(period.days);
  let station;
  let fc;
  try {
    [station, fc] = await Promise.all([loadStation(range), loadForecasts(state.source, range, FIELDS, [state.horizon])]);
  } catch (e) {
    if (my !== token) return;
    root.innerHTML = `<p class="verif-msg">Podatkov ni mogoče naložiti (${e.message}). <button type="button" class="verif-retry">Poskusi znova</button></p>`;
    return;
  }
  if (my !== token) return;

  const series = fc.series(state.horizon);
  const results = Object.fromEntries(Object.keys(PARAMS).map((param) => [param, analyze({ param, ...station, series, start: range.start, end: range.end })]));
  const r = results[state.param];
  const label = PARAMS[state.param].label;
  const archiveNote = fc.info
    ? `<p class="verif-msg">Lasten arhiv se zbira od ${new Date(fc.info.since).toLocaleDateString('sl-SI')} (posnetkov: ${fc.info.total}). Upoštevani so samo celi pretekli dnevi.${fc.info.truncated ? ` Prikazanih je zadnjih ${DATA.maxSnapshots} posnetkov.` : ''}</p>`
    : '';
  const charted = timeCharts(r, results, period.days);

  root.innerHTML = `${archiveNote}
    ${card('Povzetek', `<p class="verif-summary">${summarize(results, NAMES, period.text, horizon.label)}</p>`, `${dayLbl(range.first)} ${range.first.slice(0, 4)} – ${dayLbl(range.last)} ${range.last.slice(0, 4)}`)}
    ${card(`${label}: lestvica`, `${warnings(state.param)}${leaderboard(r)}<p class="verif-summary">${explain(r, NAMES)}</p>${statsTable(r)}`, `napoved ${horizon.label} vnaprej · skupnih primerjav: ${r.count} od ${r.possible} ${r.daily ? 'dni' : 'ur'}`)}
    ${charted.html}
    <div id="vf-horizons">${card('Natančnost po horizontu', '<p class="forecast-loading">Nalagam…</p>')}</div>
    ${card('Vsi parametri', overview(results), `napoved ${horizon.label} vnaprej`)}`;
  charted.draw.forEach((f) => f());
  horizons(my, range, station);
}

async function horizons(my, range, station) {
  const box = () => $('vf-horizons');
  const p = PARAMS[state.param];
  const event = p.kind === 'rainEvent';
  let fc;
  try {
    fc = await loadForecasts(state.source, range, p.kind === 'direction' ? ['dir'] : [p.field], HORIZONS.map((h) => h.id));
  } catch (e) {
    if (my === token) box().innerHTML = card('Natančnost po horizontu', `<p class="verif-msg">Podatkov ni mogoče naložiti (${e.message}).</p>`);
    return;
  }
  if (my !== token) return;
  const res = HORIZONS.map((h) => analyze({ param: state.param, ...station, series: fc.series(h.id), start: range.start, end: range.end }));
  const score = (r, id) => (event ? r.stats[id]?.csi : r.stats[id]?.mae) ?? null;
  const rows = DATA.models.map((m) => `<tr><th scope="row">${m.name}</th>${res.map((r) => {
    const v = score(r, m.id);
    const best = r.rank.best === m.id;
    return `<td>${v == null ? '–' : `${best ? '<strong>' : ''}${event ? num(v, 2) : withUnit(state.param, v)}${best ? '</strong>' : ''}`}</td>`;
  }).join('')}</tr>`).join('');
  const few = res.some((r) => !r.rank.enough);
  box().innerHTML = card('Natančnost po horizontu', `${chartBox('vf-c-hz', event ? 'CSI (višje je boljše)' : 'Povprečna absolutna napaka (nižje je boljše)')}
    <div class="verif-table-wrap"><table class="verif-table"><thead><tr><th scope="col">Model</th>${HORIZONS.map((h) => `<th scope="col">${h.label}</th>`).join('')}</tr></thead><tbody>${rows}
    <tr><th scope="row">Primerjav</th>${res.map((r) => `<td>${r.count}</td>`).join('')}</tr></tbody></table></div>
    ${few ? `<p class="verif-source">Pri nekaterih horizontih podatkov ni dovolj za razglasitev najboljšega (potrebnih vsaj ${LIMITS.minHours} ur oziroma ${LIMITS.minDays} dni in ${pct(LIMITS.minCoverage)} pokritost).</p>` : ''}`, PARAMS[state.param].label);
  line('vf-c-hz', HORIZONS.map((h) => h.label), DATA.models.map((m) => ds(m.id, res.map((r) => score(r, m.id)))), { bar: true, unit: event ? '' : p.unit });
}

export function initVerifPage() {
  const params = $('vf-controls');
  if (!params) return;
  const set = (key, value) => { state[key] = value; refresh(); };
  document.addEventListener('change', (e) => { if (e.target.id === 'vf-param') set('param', e.target.value); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'btn-reload' || b.classList.contains('verif-retry')) { clearCache(); refresh(); return; }
    for (const key of ['period', 'horizon', 'source', 'param']) {
      if (b.dataset[key]) {
        set(key, b.dataset[key]);
        if (b.classList.contains('vf-link')) window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }
  });
  refresh();
}
