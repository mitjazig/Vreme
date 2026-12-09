/** Sekcija »IKOPER43 – kombinirana lokalna napoved« (faza 6A: temperatura, enostavno povprečje; eksperimentalno). */
import { COMBINED } from './combined-config.js';
import { combineHourly, combineDaily, modelHorizons, currentHour, isStale } from './combined.js';
import { loadCombinedInput } from './combined-data.js';
import { localDateKey } from './alerts-engine.js';
import { CHART, baseChartOptions } from './chart-theme.js';

const TZ = 'Europe/Ljubljana';
const HOUR = 3600_000;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = (v) => (v == null ? '–' : v.toFixed(1).replace('.', ','));
const clock = (ms) => new Date(ms).toLocaleTimeString('sl-SI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dayName = (ms) => new Date(ms).toLocaleDateString('sl-SI', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
const hourLabel = (ms) => new Date(ms).toLocaleString('sl-SI', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit' });
const COMBINED_COLOR = '#f97316';
const AGREE_CLASS = ['hi', 'mid', 'low', 'bad'];

let chart = null;
let input = null;
let visible = { ECMWF: true, ICON: true, GFS: true, obs: true, band: true };

function badge(a) {
  return a ? `<span class="cmb-badge cmb-badge--${AGREE_CLASS[a.index]}">${esc(a.label)}</span>` : '<span class="cmb-badge cmb-badge--none">en model – ni večmodelska kombinacija</span>';
}

function view() {
  const hours = combineHourly({ times: input.times, models: input.models });
  const hz = modelHorizons(input.times, input.models);
  const days = combineDaily({ times: input.times, models: input.models }, { fromKey: localDateKey(input.now) });
  return { hours, hz, days, cur: currentHour(hours, input.now) };
}

function currentBlock(v) {
  const c = v.cur;
  if (!c || c.value == null) return '<p class="verif-msg">Trenutne kombinirane vrednosti ni mogoče izračunati (ni podatkov modelov).</p>';
  const w = c.names.map((n) => `${esc(n)} ${Math.round(c.weights[n])} %`).join(' · ');
  return `
    <div class="cmb-hero">
      <span class="cmb-hero__val">${f1(c.value)}<span class="cmb-hero__unit"> °C</span></span>
      <div class="cmb-hero__meta">
        <span>${c.multi ? `povprečje ${c.n} modelov` : '<strong>samo en model</strong> (ni kombinacija)'} · zdaj</span>
        <span>razpon modelov ${f1(c.min)} – ${f1(c.max)} °C (${f1(c.range)} °C)</span>
        ${badge(c.agreement)}
      </div>
    </div>
    <p class="cmb-weights">Uteži: ${w} <em>(enake – kalibracija iz zgodovinske uspešnosti še ni vključena)</em></p>`;
}

function dailyTable(v) {
  return `<div class="cmb-days" role="table" aria-label="Kombinirana dnevna napoved">${v.days.map((d) => {
    const few = d.n < COMBINED.models.length;
    return `<div class="cmb-day" role="row">
      <span class="cmb-day__n" role="cell">${esc(dayName(d.t))}</span>
      <span class="cmb-day__t" role="cell"><strong>${f1(d.tmax)}</strong> / ${f1(d.tmin)} °C</span>
      <span class="cmb-day__r" role="cell">najvišja ${f1(d.tmaxMin)}–${f1(d.tmaxMax)} °C</span>
      <span class="cmb-day__a" role="cell">${badge(d.agreement)}</span>
      <span class="cmb-day__m" role="cell">${d.n ? `${d.n} ${d.n === 1 ? 'model' : d.n < 5 ? 'modeli' : 'modelov'}` : '–'}${few && d.n ? ' <em>(manj modelov)</em>' : ''}</span>
    </div>`;
  }).join('')}</div>`;
}

function drawChart(v) {
  const canvas = document.getElementById('cmb-chart');
  if (!canvas || !window.Chart) return;
  const from = input.now - COMBINED.hoursBack * HOUR;
  const to = input.now + COMBINED.hoursAhead * HOUR;
  const hs = v.hours.filter((h) => h.t >= from && h.t <= to);
  const labels = hs.map((h) => h.t);
  const series = (name) => hs.map((h) => h.values[name] ?? null);
  const obs = hs.map((h) => (input.obs?.get(h.t) ?? null));
  const datasets = [
    { key: 'max', label: 'Najvišja med modeli', data: hs.map((h) => h.max ?? null), borderWidth: 0, pointRadius: 0, fill: false, order: 9, band: true },
    { key: 'min', label: 'Najnižja med modeli', data: hs.map((h) => h.min ?? null), borderWidth: 0, pointRadius: 0, fill: '-1', backgroundColor: 'rgba(249,115,22,0.16)', order: 9, band: true },
    ...COMBINED.models.map((m) => ({ key: m.short, label: m.name, data: series(m.short), borderColor: m.color, borderWidth: 1.2, borderDash: [4, 3], pointRadius: 0, tension: 0.25, order: 5 })),
    { key: 'obs', label: 'Meritve IKOPER43', data: obs, borderColor: '#f8fafc', backgroundColor: '#f8fafc', borderWidth: 0, showLine: false, pointRadius: 2.2, order: 2 },
    { key: 'cmb', label: 'Kombinirana IKOPER43', data: hs.map((h) => h.value), borderColor: COMBINED_COLOR, borderWidth: 3.2, pointRadius: 0, tension: 0.25, order: 1 },
  ];
  datasets.forEach((d) => { d.hidden = d.band ? !visible.band : d.key in visible ? !visible[d.key] : false; });
  const nowIdx = labels.findIndex((t) => t >= input.now);
  const opts = baseChartOptions({
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { title: (it) => hourLabel(labels[it[0].dataIndex]), label: (c) => `${c.dataset.label}: ${c.parsed.y == null ? '–' : c.parsed.y.toFixed(1).replace('.', ',')} °C` } },
    },
    scales: {
      x: { ticks: { color: CHART.text, maxRotation: 0, autoSkip: false, callback(val, i) { const t = labels[i]; const h = Number(new Date(t).toLocaleString('sl-SI', { timeZone: TZ, hour: '2-digit', hour12: false })); return h === 0 ? new Date(t).toLocaleDateString('sl-SI', { timeZone: TZ, weekday: 'short' }) : h === 12 ? '' : null; } }, grid: { color: CHART.grid } },
      y: { ticks: { color: CHART.text, callback: (v2) => `${v2}°` }, grid: { color: CHART.grid } },
    },
  });
  const nowLine = {
    id: 'cmbNow',
    afterDraw(c) {
      if (nowIdx < 0) return;
      const x = c.scales.x.getPixelForValue(nowIdx);
      const { top, bottom } = c.chartArea;
      const ctx = c.ctx; ctx.save(); ctx.strokeStyle = 'rgba(248,250,252,.55)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
    },
  };
  chart?.destroy();
  chart = new window.Chart(canvas, { type: 'line', data: { labels, datasets }, options: opts, plugins: [nowLine] });
}

function toggles() {
  const item = (k, label, color) => `<label class="cmb-tg"><input type="checkbox" data-cmb="${k}" ${visible[k] ? 'checked' : ''} /><i style="background:${color}"></i>${esc(label)}</label>`;
  return `<div class="cmb-toggles">
    ${COMBINED.models.map((m) => item(m.short, m.name, m.color)).join('')}
    ${item('obs', 'Meritve postaje', '#f8fafc')}
    ${item('band', 'Razpon modelov', 'rgba(249,115,22,.5)')}
    <span class="cmb-tg cmb-tg--fixed"><i style="background:${COMBINED_COLOR}"></i>Kombinirana IKOPER43 (vedno)</span>
  </div>`;
}

function render() {
  const el = document.getElementById('combined-content');
  if (!el || !input) return;
  const v = view();
  const sub = document.getElementById('combined-sub');
  const stale = isStale(input.fetchedAt, Date.now());
  const hzTxt = COMBINED.models.map((m) => (v.hz[m.short] ? `${m.short} do ${dayName(v.hz[m.short])}` : `${m.short}: ni podatkov`)).join(' · ');
  if (sub) sub.textContent = `Temperatura · napoved ${clock(input.fetchedAt)}`;
  const obsNote = input.obsError ? `<p class="fw-note">Meritve postaje niso dostopne (${esc(input.obsError)}); graf prikazuje samo modele.</p>` : '';
  el.innerHTML = `
    <p class="cmb-exp"><strong>Eksperimentalno:</strong> zaenkrat je kombinirana napoved enostavno povprečje razpoložljivih modelov brez lokalne korekcije in brez uteži iz zgodovinske uspešnosti. Natančnost še ni preverjena.</p>
    ${stale ? `<p class="verif-msg">Podatki so zastareli (zadnja osvežitev ${clock(input.fetchedAt)}).</p>` : ''}
    ${currentBlock(v)}
    ${toggles()}
    <div class="cmb-chart-wrap"><canvas id="cmb-chart" role="img" aria-label="Urna temperatura: kombinirana napoved, modeli in meritve"></canvas></div>
    ${obsNote}
    <h3 class="live-h">Naslednjih 7 dni</h3>
    ${dailyTable(v)}
    <details class="fw-details"><summary>Metodologija in omejitve</summary>
      <div class="fw-note cmb-method">
        <p><strong>Izračun:</strong> urna vrednost = aritmetično povprečje razpoložljivih modelov (ECMWF IFS, DWD ICON, NOAA GFS); dnevna najvišja/najnižja = povprečje ekstremov posameznih modelov (model šteje ob ≥ 80 % veljavnih ur dneva). Če ostane en sam model, rezultat ni označen kot kombinacija.</p>
        <p><strong>Razpon</strong> je najnižja in najvišja vrednost sodelujočih modelov – <em>ni</em> statistični interval zaupanja. <strong>Soglasje</strong> (razpon ≤ 1,5 / 3 / 5 °C = visoko / zmerno / majhno, sicer veliko neskladje) so začetni pragovi za temperaturo in <em>niso</em> verjetnost.</p>
        <p><strong>Višina:</strong> Open-Meteo napoved že prilagodi na višino lokacije (${input.elevation ?? '?'} m), zato dodatne višinske korekcije ni. Lokalna korekcija po meritvah IKOPER43 in uteži po uspešnosti pridejo v naslednjih fazah.</p>
        <p><strong>Horizont modelov:</strong> ${esc(hzTxt)}. Pri daljših napovedih sodeluje manj modelov.</p>
        <p>Originalne modelske napovedi ostanejo na voljo v kartici »Primerjava modelov« in na grafu zgoraj. Opozorila in ekstremi posameznih modelov ostanejo nespremenjeni; uradna opozorila ARSO imajo prednost.</p>
      </div>
    </details>`;
  el.querySelectorAll('[data-cmb]').forEach((cb) => cb.addEventListener('change', () => { visible[cb.dataset.cmb] = cb.checked; drawChart(view()); }));
  drawChart(v);
}

export async function initCombined({ force = false } = {}) {
  const el = document.getElementById('combined-content');
  if (!el) return;
  try {
    input = await loadCombinedInput({ force });
    render();
  } catch (err) {
    el.innerHTML = `<p class="verif-msg">Kombinirane napovedi ni mogoče izračunati (${esc(err.message)}). Posamezni modeli so na voljo v kartici »Primerjava modelov«.</p>`;
  }
}

/** Naloži šele, ko je sekcija vidna. */
export function lazyInitCombined() {
  const t = document.getElementById('sec-kombinirana');
  if (!t) return;
  if (!('IntersectionObserver' in window)) { initCombined(); return; }
  const io = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) { io.disconnect(); initCombined(); } }, { rootMargin: '300px' });
  io.observe(t);
}
