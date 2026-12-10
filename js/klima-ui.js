/** Klimatološki observatorij – prikaz (faza 10A: Pregled, Anomalije, Metodologija). */
import { KLIMA, ARSO_KOPER, nb } from './klima-config.js';
import { loadEra5, loadStationMonth } from './klima-data.js';
import * as K from './klima-stats.js';
import { renderRecords, renderIndices } from './klima-ui-10b.js';
import { renderTrends, renderStripes } from './klima-ui-10c.js';
import { renderEvents, renderCalendar, renderOnThisDay } from './klima-ui-10d.js';
import { renderWind, renderCompare } from './klima-ui-10e.js';
import { renderSummary } from './klima-ui-10f.js';
import { CHART, baseChartOptions } from './chart-theme.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ok = (v) => v != null && Number.isFinite(v);
const f1 = (v) => (ok(v) ? v.toFixed(1).replace('.', ',') : '–');
const f0 = (v) => (ok(v) ? String(Math.round(v)) : '–');
const sg = (v, d = 1) => (ok(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d).replace('.', ',')}` : '–');
const date = (k) => { const [y, m, d] = k.split('-').map(Number); return `${d}. ${m}. ${y}`; };
const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
const MSHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'];
const HOT = '#ef4444'; const COLD = '#3b82f6'; const WET = '#34d399'; const DRY = '#f59e0b';

const state = { location: KLIMA.defaultLocation, period: [...KLIMA.defaultPeriod], tab: 'pregled' };
let data = null;
let station = null;
let charts = {};
let controller = null;
let renderId = 0;

const src = (cls, label) => `<span class="agro-src agro-src--${cls}">${label}</span>`;
const SRC_ERA = src('reanalysis', 'reanaliza ERA5');
const SRC_CALC = src('calc', 'izračun');
const card = (title, icon, body, sub = '') => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${sub}</p></div></div><div class="agro-body">${nb(body)}</div></section>`;
const refLabel = () => `${state.period[0]}–${state.period[1]}`;

/* ——— Pregled ——— */
function periodCard(title, icon, c) {
  const a = c.anom.tmean;
  const cls = !ok(a) ? '' : a >= 0 ? 'klima-warm' : 'klima-cold';
  const rank = c.rank.tmean;
  const pr = c.pct;
  const row = (label, key, fmt = f0) => `<tr><th scope="row">${label}</th><td>${fmt(c.cur[key])}</td><td class="muted">${fmt === f0 ? f1(c.ref.norm[key]) : fmt(c.ref.norm[key])}</td></tr>`;
  const ext = [
    c.cur.maxT ? `najvišja ${f1(c.cur.maxT.value)} °C (${date(c.cur.maxT.key)})` : null,
    c.cur.minT ? `najnižja ${f1(c.cur.minT.value)} °C (${date(c.cur.minT.key)})` : null,
    c.cur.maxP && c.cur.maxP.value > 0 ? `največ padavin v dnevu ${f1(c.cur.maxP.value)} mm (${date(c.cur.maxP.key)})` : null,
  ].filter(Boolean).join(' · ');
  return card(title, icon, `<div class="klima-heads">
      <div><span class="klima-lbl">Povprečna temperatura</span><strong class="klima-num">${f1(c.cur.tmean)} °C</strong><span class="klima-anom ${cls}">${ok(a) ? `${sg(a)} °C od normale` : 'normale ni mogoče izračunati'}</span>${ok(rank) ? `<span class="klima-lbl">percentil ${f0(rank)}</span>` : ''}</div>
      <div><span class="klima-lbl">Padavine</span><strong class="klima-num">${f0(c.cur.precip)} mm</strong><span class="klima-anom">${ok(pr) ? `${f0(pr)} % običajnih (${sg(c.anom.precip, 0)} mm)` : ok(c.anom.precip) ? `${sg(c.anom.precip, 0)} mm` : '–'}</span>${ok(c.rank.precip) ? `<span class="klima-lbl">percentil ${f0(c.rank.precip)}</span>` : ''}</div>
    </div>
    <table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>Letos</th><th>Normala</th></tr></thead><tbody>
      ${row('Povprečna najvišja (°C)', 'tmax', f1)}${row('Povprečna najnižja (°C)', 'tmin', f1)}
      ${row('Vroči dnevi (Tmax ≥ 30 °C)', 'hot')}${row('Tropske noči (Tmin ≥ 20 °C)', 'tropical')}
      ${row('Hladni dnevi (Tmin < 0 °C)', 'frost')}${row('Ledeni dnevi (Tmax < 0 °C)', 'ice')}
      ${row('Dnevi s padavinami (≥ 1 mm)', 'wetDays')}${row('Najdaljše suho obdobje (dni)', 'drySpell')}${row('Najdaljše mokro obdobje (dni)', 'wetSpell')}
    </tbody></table>
    ${ext ? `<p class="agro-note">Ekstremi obdobja v ERA5: ${ext}.</p>` : ''}`,
  `${date(c.win.from)} – ${date(c.win.to)} · primerjava z istim delom leta ${refLabel()}`);
}

function stationCard() {
  if (station === undefined) return '';
  if (!station) return card('Postaja IKOPER43, tekoči mesec', '📡', '<p class="verif-msg">Meritve postaje trenutno niso dostopne.</p>', src('station', 'meritev postaje'));
  const last = station.last ? station.last.toLocaleString('sl-SI', { timeZone: 'Europe/Ljubljana', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';
  return card('Postaja IKOPER43, tekoči mesec', '📡', `<p class="agro-line">Povprečna temperatura meritev <strong>${f1(station.tmean)} °C</strong> (od ${f1(station.tmin)} do ${f1(station.tmax)} °C) · padavine <strong>${f1(station.precip)} mm</strong> v ${station.days} dneh z meritvami${station.incompleteDays ? ` (${station.incompleteDays} nepopolnih)` : ''}.</p>
    <p class="agro-note">Zadnja meritev ${last}. Postaja ima podatke šele od 2020, zato zanjo normale ni; teh vrednosti ne primerjamo z normalo ERA5 (druga metoda in merilno okolje).</p>`, src('station', 'meritev postaje'));
}

function arsoCard(lastKey) {
  const m = Number(lastKey.slice(5, 7)) - 1;
  const rows = ARSO_KOPER.rows.map((r) => `<tr><th scope="row">${r.label}</th><td>${String(r.months[m]).replace('.', ',')} ${r.unit}</td><td>${String(r.year).replace('.', ',')} ${r.unit}</td></tr>`).join('');
  return card('Uradna normala ARSO – Koper', '🏛️', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>${MONTHS[m]}</th><th>leto</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="agro-note">Meritve postaje ARSO Koper (56 m), 1991–2020, homogenizirani nizi. <a class="inline-link" href="${ARSO_KOPER.url}" target="_blank" rel="noopener">Vir: ARSO</a>. Prikazano samo za primerjavo: anomalije zgoraj se računajo iz ERA5, ki se od teh meritev opazno razlikuje (zlasti pri padavinah in vročih dnevih).</p>`, `${src('station', 'meritve ARSO')} celotni meseci in leto`);
}

function overviewHtml() {
  const w = K.toDateWindows(data.lastKey);
  const c = { month: K.compare(data.map, w.month, state.period), season: K.compare(data.map, w.season, state.period), year: K.compare(data.map, w.year, state.period) };
  const s = w.season.season;
  const seasonName = `${s.label} ${s.id === 'DJF' ? `${s.year - 1}/${String(s.year).slice(2)}` : s.year}`;
  const short = c.month.cur.days < 7 ? `<p class="agro-status agro-status--warn">Tekoči mesec ima šele ${c.month.cur.days} dni podatkov; odstopanje se lahko še močno spremeni.</p>` : '';
  return `${short}${periodCard(`Tekoči mesec: ${MONTHS[Number(data.lastKey.slice(5, 7)) - 1]}`, '📅', c.month)}
    ${periodCard(seasonName, '🍂', c.season)}
    ${periodCard(`Leto ${w.year.year} do zadnjega podatka`, '📈', c.year)}
    ${stationCard()}${state.location === 'koper' ? arsoCard(data.lastKey) : ''}`;
}

/* ——— Anomalije ——— */
function anomaliesHtml() {
  const year = Number(data.lastKey.slice(0, 4));
  const same = K.ranked(K.annualSeries(data.map, state.period, Math.max(data.startYear, state.period[0]), data.lastKey, data.lastKey.slice(5)), 'tmean');
  const cur = same.find((r) => r.year === year);
  const top = same.slice(0, 5);
  if (cur && !top.includes(cur)) top.push(cur);
  const rankRows = top.map((r) => `<tr${r.year === year ? ' class="klima-current"' : ''}><th scope="row">${r.place}.</th><td>${r.year}</td><td>${f1(r.tmean)} °C</td><td>${sg(r.tAnom)} °C</td></tr>`).join('');
  const months = K.monthlyAnomalies(data.map, year, state.period, data.lastKey);
  const mRows = months.map((m) => `<tr><th scope="row">${MONTHS[m.month - 1]}${m.partial ? ' (do zdaj)' : ''}</th><td>${f1(m.cur.tmean)} °C</td><td class="${ok(m.anom.tmean) ? (m.anom.tmean >= 0 ? 'klima-warm' : 'klima-cold') : ''}">${sg(m.anom.tmean)} °C</td><td>${f0(m.cur.precip)} mm</td><td>${ok(m.pct) ? `${f0(m.pct)} %` : '–'}</td></tr>`).join('');
  const chart = (id, label) => `<div class="agro-chart"><canvas id="${id}" role="img" aria-label="${label}"></canvas></div>`;
  return `${card(`Mesečne anomalije ${year}`, '🌡️', `${chart('klima-month', 'Mesečne temperaturne anomalije')}<table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>T</th><th>Anomalija</th><th>Padavine</th><th>% normale</th></tr></thead><tbody>${mRows}</tbody></table>`, `${SRC_ERA} ${SRC_CALC} normala ${refLabel()}`)}
    ${card('Dnevne anomalije, zadnjih 90 dni', '📊', chart('klima-daily', 'Dnevne temperaturne anomalije'), `${SRC_ERA} normala dneva: ± ${KLIMA.dayNormalHalfWindow} dni, ${refLabel()}`)}
    ${card(`Kumulativna temperaturna anomalija ${year}`, '➕', chart('klima-cumt', 'Kumulativna temperaturna anomalija'), `${SRC_CALC} vsota dnevnih anomalij od 1. 1. (°C·dan)`)}
    ${card(`Kumulativne padavine ${year}`, '🌧️', chart('klima-cump', 'Kumulativne padavine in normala'), `${SRC_ERA} proti povprečnemu poteku ${refLabel()}`)}
    ${card('Sezonske anomalije', '🍃', chart('klima-season', 'Sezonske temperaturne anomalije'), `${SRC_ERA} zadnjih 12 zaključenih sezon`)}
    ${card('Letne anomalije', '🗓️', chart('klima-annual', 'Letne temperaturne anomalije'), `${SRC_ERA} samo celotna leta`)}
    ${card(`Razvrstitev let (1. 1. – ${date(data.lastKey).replace(/ \d{4}$/, '')})`, '🏅', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th>Mesto</th><th>Leto</th><th>Povprečje</th><th>Anomalija</th></tr></thead><tbody>${rankRows}</tbody></table><p class="agro-note">Najtoplejša leta v istem delu leta med ${same.length} leti od ${Math.max(data.startYear, state.period[0])}.</p>`, `${SRC_ERA} ${SRC_CALC}`)}`;
}

function bar(id, labels, values, unit, colors = [HOT, COLD]) {
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  charts[id]?.destroy();
  charts[id] = new window.Chart(el, {
    type: 'bar',
    data: { labels, datasets: [{ label: `Anomalija (${unit})`, data: values, backgroundColor: values.map((v) => (v >= 0 ? colors[0] : colors[1])) }] },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: CHART.grid } },
        y: { ticks: { color: CHART.text }, grid: { color: CHART.grid }, title: { display: true, text: unit, color: CHART.text } },
      },
      plugins: { legend: { display: false } },
    }),
  });
}
function lines(id, labels, sets, unit) {
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  charts[id]?.destroy();
  charts[id] = new window.Chart(el, {
    type: 'line',
    data: { labels, datasets: sets.map((s) => ({ pointRadius: 0, borderWidth: 2, tension: 0.15, ...s })) },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: CHART.grid } },
        y: { ticks: { color: CHART.text }, grid: { color: CHART.grid }, title: { display: true, text: unit, color: CHART.text } },
      },
      plugins: { legend: { labels: { color: CHART.text, boxWidth: 10, font: { size: 11 } } } },
    }),
  });
}
function drawCharts() {
  const { map, lastKey } = data;
  const year = Number(lastKey.slice(0, 4));
  const short = (k) => `${Number(k.slice(8))}. ${Number(k.slice(5, 7))}.`;
  const months = K.monthlyAnomalies(map, year, state.period, lastKey);
  bar('klima-month', months.map((m) => `${MSHORT[m.month - 1]}${m.partial ? '*' : ''}`), months.map((m) => m.anom.tmean), '°C');
  const from = new Date(Date.parse(`${lastKey}T00:00:00Z`) - 89 * 86400000).toISOString().slice(0, 10);
  const daily = K.dailyAnomalies(map, from, lastKey, state.period);
  bar('klima-daily', daily.map((d) => short(d.key)), daily.map((d) => d.value), '°C');
  const ytd = K.dailyAnomalies(map, `${year}-01-01`, lastKey, state.period);
  lines('klima-cumt', ytd.map((d) => short(d.key)), [{ label: 'Vsota anomalij', data: ytd.map((d) => d.cumulative), borderColor: HOT }], '°C·dan');
  const cp = K.cumulativePrecip(map, year, lastKey, state.period);
  lines('klima-cump', cp.map((d) => short(d.key)), [
    { label: `Letos ${year}`, data: cp.map((d) => d.current), borderColor: WET },
    { label: `Normala ${refLabel()}`, data: cp.map((d) => d.normal), borderColor: DRY, borderDash: [5, 4] },
  ], 'mm');
  const seasons = K.seasonalAnomalies(map, state.period, lastKey, 12);
  bar('klima-season', seasons.map((s) => `${s.label.slice(0, 3)} ${String(s.year).slice(2)}`), seasons.map((s) => s.anom.tmean), '°C');
  const annual = K.annualSeries(map, state.period, Math.max(data.startYear, state.period[0]), lastKey);
  bar('klima-annual', annual.map((r) => r.year), annual.map((r) => r.tAnom), '°C');
}

/* ——— Metodologija ——— */
function methodHtml() {
  const loc = KLIMA.locations[state.location];
  return card('Metodologija in omejitve', '📘', `<div class="agro-method">
    <p><strong>Vir:</strong> reanaliza ERA5 (ECMWF/Copernicus) prek Open-Meteo Historical API, mreža približno 25 km, za točko ${esc(loc.label)} (višinska prilagoditev na ${loc.elevation} m). Reanaliza <strong>ni meritev postaje</strong>. Podatki zamujajo nekaj dni.</p>
    <p><strong>Anomalija</strong> = vrednost − normala istega vira in istega koledarskega okna. Tekoči mesec, sezona in leto se primerjajo samo z istim delom v referenčnih letih. Meteorološka zima (december–februar) šteje k letu januarja.</p>
    <p><strong>Padavine:</strong> odstopanje v mm in delež normale; pri normali 0 deleža ni.</p>
    <p><strong>Percentil:</strong> delež referenčnih let z nižjo vrednostjo (enake štejejo polovično).</p>
    <p><strong>Popolnost:</strong> povprečje temperature za mesec ni izračunano pri 11 ali več manjkajočih dneh ali 5 zaporednih (smernice WMO). Vsote in števci dni zahtevajo vse dni. Normala zahteva vsaj ${Math.round(KLIMA.minRefShare * 100)} % referenčnih let (izbira portala). Manjkajoči podatki niso nikoli ničla.</p>
    <p><strong>Rekordi in indeksi:</strong> pravila popolnosti so navedena ob posameznem prikazu.</p>
    <p><strong>Pragovi dni:</strong> vroči Tmax ≥ 30 °C, tropske noči Tmin ≥ 20 °C, hladni Tmin < 0 °C, ledeni Tmax < 0 °C, padavinski ≥ ${KLIMA.wetDayMm} mm. Standardni indeksi ETCCDI (z drugačnimi neenačaji) so v zavihku Indeksi.</p>
    <p><strong>Razlika do ARSO:</strong> za Koper 1991–2020 ERA5 daje približno 14,8 °C in 1265 mm na leto, ARSO postaja 15,0 °C in 988 mm; vročih dni je v ERA5 približno pol manj. Zato ERA5 primerjamo samo z ERA5.</p>
    <p>Kakovost naloženega niza: ${data.duplicates} podvojenih zapisov, ${data.invalid} neveljavnih vrednosti.</p></div>`, SRC_ERA);
}

/* ——— okvir ——— */
function panelHtml() {
  if (state.tab === 'anomalije') return anomaliesHtml();
  if (state.tab === 'metodologija') return methodHtml();
  return overviewHtml();
}
function render() {
  const root = document.getElementById('klima-root');
  if (!root) return;
  // veter temelji samo na meritvah postaje, zato deluje tudi brez zgodovinskega API
  if (state.tab === 'veter') {
    renderId += 1;
    const own = renderId;
    root.innerHTML = '<div id="klima-panel"></div>';
    const host = root.firstElementChild;
    renderWind(host, () => own === renderId && host.isConnected);
    return;
  }
  if (!data) return;
  Object.values(charts).forEach((c) => c.destroy());
  charts = {};
  const loc = KLIMA.locations[state.location];
  renderId += 1;
  const own = renderId;
  const status = `<p class="agro-status">${esc(loc.label)} · ${SRC_ERA} · zadnji podatek <strong>${date(data.lastKey)}</strong> · normala ${refLabel()}</p>`;
  if (['rekordi', 'indeksi', 'trendi', 'crte', 'valovi', 'koledar', 'natadan', 'veter', 'primerjave', 'povzetek'].includes(state.tab)) {
    root.innerHTML = `${status}<div id="klima-panel"></div>`;
    const host = root.querySelector('#klima-panel');
    const isCurrent = () => own === renderId && host.isConnected;
    if (state.tab === 'rekordi') renderRecords(host, data, state.location, isCurrent);
    else if (state.tab === 'indeksi') renderIndices(host, data, state.location, state.period, isCurrent);
    else if (state.tab === 'trendi') renderTrends(host, data, state.location, isCurrent);
    else if (state.tab === 'crte') renderStripes(host, data, state.location, state.period, isCurrent);
    else if (state.tab === 'primerjave') renderCompare(host, data);
    else if (state.tab === 'povzetek') renderSummary(host, data, state.location, state.period);
    else {
      const fn = { valovi: renderEvents, koledar: renderCalendar, natadan: renderOnThisDay }[state.tab];
      fn(host, data, state.location, state.period, isCurrent);
    }
    return;
  }
  root.innerHTML = `${status}${panelHtml()}`;
  if (state.tab === 'anomalije') drawCharts();
}

async function load({ force = false } = {}) {
  const root = document.getElementById('klima-root');
  controller?.abort();
  const own = new AbortController();
  controller = own;
  root.innerHTML = '<p class="forecast-loading">Nalagam zgodovinske podatke…</p>';
  try {
    const d = await loadEra5(state.location, Math.min(state.period[0], KLIMA.defaultPeriod[0]), { signal: own.signal, force });
    if (own.signal.aborted) return;
    data = d;
    if (state.tab !== 'veter') render();
  } catch (err) {
    if (own.signal.aborted) return;
    data = null;
    if (state.tab !== 'veter') root.innerHTML = `<p class="verif-msg">Zgodovinskih podatkov ni mogoče naložiti (${esc(err.message)}). Ostali deli portala delujejo.</p>`;
  }
}

async function setPeriod(from, to) {
  const previous = state.period;
  state.period = [from, to];
  if (data && data.startYear <= from) { render(); return; }
  if (!data) { load(); return; }
  // starejši del niza: ob napaki obdržimo že prikazano obdobje
  controller?.abort();
  const own = new AbortController();
  controller = own;
  const root = document.getElementById('klima-root');
  root.innerHTML = '<p class="forecast-loading">Nalagam starejše podatke…</p>';
  try {
    const d = await loadEra5(state.location, from, { signal: own.signal });
    if (own.signal.aborted) return;
    data = d;
    render();
  } catch (err) {
    if (own.signal.aborted) return;
    state.period = previous;
    document.getElementById('klima-period').value = KLIMA.periods.some(([a, b]) => a === previous[0] && b === previous[1]) ? previous.join('-') : 'custom';
    render();
    root.insertAdjacentHTML('afterbegin', `<p class="agro-status agro-status--warn" role="alert">Obdobja ${from}–${to} ni bilo mogoče naložiti (${esc(err.message)}). Prikazano ostaja ${refLabel()}.</p>`);
  }
}

export function initKlima() {
  const loc = document.getElementById('klima-location');
  const per = document.getElementById('klima-period');
  const custom = document.getElementById('klima-custom');
  const msg = document.getElementById('klima-custom-msg');
  loc.innerHTML = Object.entries(KLIMA.locations).map(([id, l]) => `<option value="${id}">${l.label}</option>`).join('');
  per.innerHTML = `${KLIMA.periods.map(([a, b]) => `<option value="${a}-${b}">${a}–${b}</option>`).join('')}<option value="custom">lastno obdobje…</option>`;
  loc.addEventListener('change', () => { state.location = loc.value; data = null; load(); });
  per.addEventListener('change', () => {
    custom.hidden = per.value !== 'custom';
    if (per.value !== 'custom') setPeriod(...per.value.split('-').map(Number));
  });
  document.getElementById('klima-apply').addEventListener('click', () => {
    const a = Number(document.getElementById('klima-from').value);
    const b = Number(document.getElementById('klima-to').value);
    const lastFull = new Date().getFullYear() - 1;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < KLIMA.firstYear + 1 || b > lastFull || b - a + 1 < KLIMA.minCustomYears) {
      msg.textContent = `Vnesite leta med ${KLIMA.firstYear + 1} in ${lastFull}, najmanj ${KLIMA.minCustomYears} let.`;
      return;
    }
    msg.textContent = '';
    setPeriod(a, b);
  });
  document.querySelectorAll('[data-klima-tab]').forEach((btn) => btn.addEventListener('click', () => {
    state.tab = btn.dataset.klimaTab;
    document.querySelectorAll('[data-klima-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === btn)));
    if (!data && state.tab !== 'veter') load();
    else render();
  }));
  document.getElementById('btn-reload')?.addEventListener('click', () => load({ force: true }));
  station = undefined;
  loadStationMonth().catch(() => null).then((s) => { station = s; if (data && state.tab === 'pregled') render(); });
  load();
}
