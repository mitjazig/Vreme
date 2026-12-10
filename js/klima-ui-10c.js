/** Zavihka »Trendi« in »Podnebne črte« (10C). */
import { KLIMA, nb } from './klima-config.js';
import { loadEra5 } from './klima-data.js';
import * as T from './klima-trends.js';
import { CHART, baseChartOptions } from './chart-theme.js';

export const FIRST = 1961;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, d = 1) => (v != null && Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '–');
const sg = (v, d = 2) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), d)}`;
const src = (cls, text) => `<span class="agro-src agro-src--${cls}">${text}</span>`;
const SRC = `${src('reanalysis', 'reanaliza ERA5')} ${src('calc', 'izračun')}`;
const card = (title, icon, body, sub = '') => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${sub}</p></div></div><div class="agro-body">${nb(body)}</div></section>`;

const VARS = [
  { id: 'tmean', label: 'Povprečna temperatura', unit: '°C', dec: 2 },
  { id: 'tmax', label: 'Povprečna najvišja temperatura', unit: '°C', dec: 2 },
  { id: 'tmin', label: 'Povprečna najnižja temperatura', unit: '°C', dec: 2 },
  { id: 'precip', label: 'Padavine', unit: 'mm', dec: 1 },
  { id: 'hot', label: 'Vroči dnevi (Tmax ≥ 30 °C)', unit: 'dni', dec: 1 },
  { id: 'tropical', label: 'Tropske noči (Tmin ≥ 20 °C)', unit: 'dni', dec: 1 },
  { id: 'frost', label: 'Hladni dnevi (Tmin < 0 °C)', unit: 'dni', dec: 1 },
];
const SEASONS = [['year', 'celo leto'], ['DJF', 'zima'], ['MAM', 'pomlad'], ['JJA', 'poletje'], ['SON', 'jesen']];
const sel = { v: 'tmean', season: 'year', from: FIRST, ma: 10 };
let chart = null;

/** Niz od 1961; ob napaki (omejitev API) ostane že naloženi, z opozorilom. */
export async function longSeries(data, locationId) {
  try {
    return { full: await loadEra5(locationId, FIRST), warn: '' };
  } catch (err) {
    return { full: data, warn: `<p class="agro-status agro-status--warn" role="alert">Podatkov od ${FIRST} ni bilo mogoče naložiti (${esc(err.message)}). Prikaz se začne z letom ${data.startYear}.</p>` };
  }
}

export async function renderTrends(host, data, locationId, isCurrent) {
  host.innerHTML = '<p class="forecast-loading">Nalagam dolgi niz podatkov…</p>';
  const { full, warn } = await longSeries(data, locationId);
  if (!isCurrent()) return;
  const first = Math.max(FIRST, full.startYear);
  const starts = [...new Set([first, 1981, 1991])].filter((y) => y >= first);
  if (!starts.includes(sel.from)) sel.from = first;
  const opt = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('');
  host.innerHTML = `${warn}${card('Trend', '📈', `<div class="agro-form">
      <label>Količina <select id="tr-v">${opt(VARS.map((v) => [v.id, v.label]), sel.v)}</select></label>
      <label>Del leta <select id="tr-s">${opt(SEASONS, sel.season)}</select></label>
      <label>Od leta <select id="tr-f">${opt(starts.map((y) => [y, y]), sel.from)}</select></label>
      <label>Drseče povprečje <select id="tr-m">${opt([[5, '5 let'], [10, '10 let'], [30, '30 let']], sel.ma)}</select></label>
    </div><div id="tr-out" aria-live="polite"></div><div class="agro-chart"><canvas id="tr-chart" role="img" aria-label="Vrednosti po letih s trendom"></canvas></div>
    <p class="agro-note">Senov naklon je mediana naklonov med vsemi pari let in je manj občutljiv na izjemna leta kot linearna regresija. Značilnost: Mann-Kendallov test s popravkom za avtokorelacijo (Hamed in Rao, 1998), meja p &lt; 0,05. Trend opisuje samo prikazano obdobje in <strong>ni napoved</strong>. Reanaliza pred letom 1979 (brez satelitov) je manj zanesljiva, padavinski trendi v reanalizi pa so posebej negotovi.</p>`, `${SRC} samo zaključena obdobja`)}`;

  const draw = () => {
    const v = VARS.find((x) => x.id === sel.v);
    const rows = T.seriesFor(full.map, sel.v, sel.season, sel.from, full.lastKey);
    const t = T.trend(rows);
    const out = host.querySelector('#tr-out');
    if (!t) {
      out.innerHTML = `<p class="verif-msg">Za trend je potrebnih vsaj ${T.MIN_TREND_YEARS} popolnih let; na voljo jih je ${rows.length}.</p>`;
    } else {
      const sig = t.mk.p < 0.05;
      const dir = !sig ? 'Statistično značilnega trenda ni' : t.senPerDecade > 0 ? 'Statistično značilno naraščanje' : t.senPerDecade < 0 ? 'Statistično značilno upadanje' : 'Statistično značilen trend z ničelnim Senovim naklonom';
      out.innerHTML = `<p class="agro-line"><strong>${dir}</strong> (${t.from}–${t.to}, ${t.n} let).</p>
        <table class="agro-tbl agro-tbl--wide"><tbody>
        <tr><th scope="row">Senov naklon</th><td><strong>${sg(t.senPerDecade, v.dec)} ${v.unit} na desetletje</strong></td></tr>
        <tr><th scope="row">Linearni trend</th><td>${sg(t.linearPerDecade, v.dec)} ${v.unit} na desetletje (R² ${num(t.fit.r2, 2)})</td></tr>
        <tr><th scope="row">Mann-Kendall</th><td>${t.mk.p < 0.001 ? 'p &lt; 0,001' : `p = ${num(t.mk.p, 3)}`}</td></tr></tbody></table>`;
    }
    if (!window.Chart) return;
    chart?.destroy();
    const line = (label, d, color, extra = {}) => ({ label, data: d, borderColor: color, backgroundColor: color, pointRadius: 0, borderWidth: 2, ...extra });
    chart = new window.Chart(host.querySelector('#tr-chart'), {
      type: 'line',
      data: {
        labels: rows.map((r) => r.year),
        datasets: [
          line(v.label, rows.map((r) => r.value), '#94a3b8', { pointRadius: 2, borderWidth: 1 }),
          line(`${sel.ma}-letno povprečje`, T.movingAverage(rows, sel.ma), '#f59e0b'),
          ...(t ? [line('Linearni trend', rows.map((r) => t.fit.intercept + t.fit.slope * r.year), '#ef4444', { borderDash: [5, 4] })] : []),
        ],
      },
      options: baseChartOptions({
        scales: {
          x: { ticks: { color: CHART.text, font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: CHART.grid } },
          y: { ticks: { color: CHART.text }, grid: { color: CHART.grid }, title: { display: true, text: v.unit, color: CHART.text } },
        },
      }),
    });
  };
  for (const [id, key] of [['tr-v', 'v'], ['tr-s', 'season'], ['tr-f', 'from'], ['tr-m', 'ma']]) {
    host.querySelector(`#${id}`).addEventListener('change', (e) => {
      sel[key] = key === 'from' || key === 'ma' ? Number(e.target.value) : e.target.value;
      draw();
    });
  }
  draw();
}

/** Slika za deljenje: naslov, črte, leta, legenda in vir. */
function paint(canvas, s, place, period) {
  const W = 1200; const H = 630;
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  const font = (px, bold) => `${bold ? '700 ' : ''}${px}px 'DM Sans', system-ui, sans-serif`;
  c.fillStyle = '#0b1220'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#e2e8f0'; c.font = font(34, true);
  const first = s.rows[0].year; const last = s.rows.at(-1).year;
  c.fillText(`Podnebne črte – ${place}, ${first}–${last}`, 40, 56);
  c.fillStyle = '#94a3b8'; c.font = font(20);
  c.fillText(`Letna povprečna temperatura, odstop od povprečja ${period[0]}–${period[1]} (${num(s.normal, 1)} °C)`, 40, 90);
  // x po letih, da manjkajoče leto ostane vidna vrzel
  const w = (W - 80) / (last - first + 1);
  for (const r of s.rows) { c.fillStyle = r.color; c.fillRect(40 + (r.year - first) * w, 115, w + 0.5, 390); }
  c.fillStyle = '#94a3b8'; c.font = font(18);
  c.textAlign = 'left'; c.fillText(String(first), 40, 532);
  c.textAlign = 'right'; c.fillText(String(last), W - 40, 532);
  c.textAlign = 'center';
  for (let i = 0; i <= 200; i++) { c.fillStyle = T.stripeColor(i / 100 - 1, 1); c.fillRect(450 + i * 1.5, 520, 2, 14); }
  c.fillStyle = '#94a3b8';
  c.fillText(`−${num(s.maxAbs, 1)} °C`, 400, 533); c.fillText(`+${num(s.maxAbs, 1)} °C`, 805, 533);
  c.textAlign = 'left'; c.font = font(16);
  c.fillText('Vir: reanaliza ERA5 (Copernicus Climate Change Service) prek Open-Meteo, CC BY 4.0. Modelski podatki, ne meritve.', 40, 580);
  c.fillText('Vreme Koper – IKOPER43 · zamisel podnebnih črt: Ed Hawkins', 40, 606);
}

export async function renderStripes(host, data, locationId, period, isCurrent) {
  host.innerHTML = '<p class="forecast-loading">Nalagam dolgi niz podatkov…</p>';
  const { full, warn } = await longSeries(data, locationId);
  if (!isCurrent()) return;
  const series = T.seriesFor(full.map, 'tmean', 'year', Math.max(FIRST, full.startYear), full.lastKey);
  const s = T.stripes(series, period);
  if (!s) { host.innerHTML = `${warn}<p class="verif-msg">Za referenčno obdobje ${period[0]}–${period[1]} ni dovolj podatkov.</p>`; return; }
  const place = KLIMA.locations[locationId].label;
  const rows = [...s.rows].reverse().map((r) => `<tr><th scope="row">${r.year}</th><td>${num(r.value, 1)} °C</td><td>${sg(r.anom, 1)} °C</td></tr>`).join('');
  host.innerHTML = `${warn}${card('Podnebne črte', '🌡️', `<canvas id="stripes" class="klima-stripes" role="img" aria-label="Podnebne črte za ${esc(place)}, ${s.rows[0].year}–${s.rows.at(-1).year}; vrednosti so v preglednici spodaj"></canvas>
    <p class="klima-actions"><button type="button" id="stripes-save" class="fw-toggle__btn">Shrani PNG</button> <button type="button" id="stripes-share" class="fw-toggle__btn" hidden>Deli</button> <span id="stripes-msg" class="klima-lbl" role="status"></span></p>
    <p class="agro-note">Vsaka črta je eno popolno leto: modra hladnejše, rdeča toplejše od povprečja referenčnega obdobja. Tekoče leto ni vključeno.</p>
    <details><summary>Vrednosti po letih</summary><table class="agro-tbl agro-tbl--wide"><thead><tr><th>Leto</th><th>Povprečje</th><th>Odstop</th></tr></thead><tbody>${rows}</tbody></table></details>`, `${SRC} referenca ${period[0]}–${period[1]}`)}`;
  const canvas = host.querySelector('#stripes');
  paint(canvas, s, place, period);
  const name = `podnebne-crte-${locationId}-${s.rows[0].year}-${s.rows.at(-1).year}.png`;
  const blob = () => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Slike ni mogoče ustvariti'))), 'image/png'));
  const msg = host.querySelector('#stripes-msg');
  host.querySelector('#stripes-save').addEventListener('click', async () => {
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await blob());
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (err) { msg.textContent = err.message; }
  });
  const share = host.querySelector('#stripes-share');
  if (navigator.canShare?.({ files: [new File([], name, { type: 'image/png' })] })) {
    share.hidden = false;
    share.addEventListener('click', async () => {
      try {
        await navigator.share({ files: [new File([await blob()], name, { type: 'image/png' })], title: `Podnebne črte – ${place}` });
      } catch (err) { if (err.name !== 'AbortError') msg.textContent = 'Deljenje ni uspelo; sliko lahko shranite.'; }
    });
  }
}
