/** Zavihki »Valovi in suša«, »Koledar« in »Na ta dan« (10D). */
import { KLIMA, nb } from './klima-config.js';
import { loadStationAll } from './klima-data.js';
import * as E from './klima-events.js';
import * as K from './klima-stats.js';
import { percentileThresholds } from './klima-indices.js';
import { stationDays } from './klima-records.js';
import { stripeColor } from './klima-trends.js';
import { longSeries, FIRST } from './klima-ui-10c.js';
import { localDateKey } from './alerts-engine.js';
import { CHART, baseChartOptions } from './chart-theme.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ok = (v) => v != null && Number.isFinite(v);
const num = (v, d = 1) => (ok(v) ? v.toFixed(d).replace('.', ',') : '–');
const sg = (v, d = 1) => (ok(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), d)}` : '–');
const date = (k) => { const [y, m, d] = k.split('-').map(Number); return `${d}. ${m}. ${y}`; };
const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
const src = (cls, text) => `<span class="agro-src agro-src--${cls}">${text}</span>`;
const SRC = `${src('reanalysis', 'reanaliza ERA5')} ${src('calc', 'izračun')}`;
const card = (title, icon, body, sub = '') => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${sub}</p></div></div><div class="agro-body">${nb(body)}</div></section>`;
const table = (head, rows) => `<table class="agro-tbl agro-tbl--wide"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

/* ——— Valovi in suša ——— */
let chart = null;
export async function renderEvents(host, data, locationId, period, isCurrent) {
  host.innerHTML = '<p class="forecast-loading">Nalagam dolgi niz podatkov…</p>';
  const { full, warn } = await longSeries(data, locationId);
  if (!isCurrent()) return;
  const first = Math.max(FIRST, full.startYear);
  const from = `${first}-01-01`;
  const lastYear = Number(full.lastKey.slice(0, 4));
  const limit = E.HEAT.threshold[locationId];
  const heat = E.heatWaves(full.map, limit, from, full.lastKey);
  const th = percentileThresholds(full.map, period);
  const cold = th ? E.coldWaves(full.map, th.tn10, from, full.lastKey) : null;
  const dry = E.drySpells(full.map, from, full.lastKey);
  const span = (e) => `${date(e.from)} – ${date(e.to)}${e.ongoing ? ' <em>(še traja ob zadnjem podatku)</em>' : ''}`;
  const recent = (list) => [...list].reverse().slice(0, 8);
  const longest = (list) => [...list].sort((a, b) => b.days - a.days).slice(0, 5);
  const block = (list, head, row, none) => (list.length
    ? `<h4 class="klima-sub">Najdaljši</h4>${table(head, longest(list).map(row))}<h4 class="klima-sub">Zadnji</h4>${table(head, recent(list).map(row))}`
    : `<p class="agro-line">${none}</p>`);
  const heatRow = (e) => `<tr><td>${span(e)}</td><td>${e.days}</td><td>${num(e.mean)} °C</td><td>${num(e.peak)} °C</td></tr>`;
  const dryRow = (e) => `<tr><td>${span(e)}</td><td>${e.days}</td><td>${num(e.total)} mm</td></tr>`;
  host.innerHTML = `${warn}${card('Vročinski valovi', '🔥', `<p class="agro-line">Od ${first} jih je bilo <strong>${heat.length}</strong>.</p><div class="agro-chart"><canvas id="ev-chart" role="img" aria-label="Število dni v vročinskih valovih po letih"></canvas></div>
      ${block(heat, ['Kdaj', 'Dni', 'Povprečje', 'Najvišja'], heatRow, 'V nizu ni nobenega vročinskega vala.')}
      <p class="agro-note">Najmanj ${E.HEAT.minDays} zaporedni dnevi s povprečno dnevno temperaturo nad ${limit} °C, po <a class="inline-link" href="https://meteo.arso.gov.si/met/sl/climate/current/heat_indices/" target="_blank" rel="noopener">pragovih ARSO</a>${locationId === 'rakitovec' ? ' (uvrstitev Rakitovca med hribovita območja je naša)' : ''}. Izračunano iz reanalize, zato se lahko razlikuje od uradnih razglasitev.</p>`, SRC)}
    ${card('Hladni valovi', '❄️', cold ? `<p class="agro-line">Od ${first} jih je bilo <strong>${cold.length}</strong>.</p>${block(cold, ['Kdaj', 'Dni', 'Povp. najnižja', 'Najnižja'], heatRow, 'V nizu ni nobenega hladnega vala.')}
      <p class="agro-note">Definicija portala (ARSO je ne navaja): najmanj ${E.COLD_MIN_DAYS} zaporedni dnevi z najnižjo temperaturo pod 10. percentilom za ta koledarski dan v obdobju ${period[0]}–${period[1]}. Hladni val je zato glede na letni čas hladno obdobje, ne nujno zmrzal.</p>` : `<p class="verif-msg">Za obdobje ${period[0]}–${period[1]} ni dovolj podatkov.</p>`, SRC)}
    ${card('Sušna obdobja', '🏜️', `<p class="agro-line">Od ${first} jih je bilo <strong>${dry.length}</strong>.</p>${block(dry, ['Kdaj', 'Dni', 'Padlo skupaj'], dryRow, 'V nizu ni nobenega tako dolgega sušnega obdobja.')}
      <p class="agro-note">Definicija portala: najmanj ${E.DRY_MIN_DAYS} zaporednih dni z manj kot ${E.DRY_MM} mm padavin. To je meteorološko suho obdobje, ne ocena suše v tleh (ta je na strani Agro).</p>`, SRC)}`;
  if (!window.Chart) return;
  // nedokončano leto označimo z zvezdico
  const py = E.perYear(heat, first, lastYear);
  chart?.destroy();
  chart = new window.Chart(host.querySelector('#ev-chart'), {
    type: 'bar',
    data: { labels: py.map((r) => (r.year === lastYear && !full.lastKey.endsWith('12-31') ? `${r.year}*` : r.year)), datasets: [{ label: 'Dni v vročinskih valovih', data: py.map((r) => r.days), backgroundColor: '#ef4444' }] },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, font: { size: 10 }, maxTicksLimit: 12 }, grid: { color: CHART.grid } },
        y: { ticks: { color: CHART.text }, grid: { color: CHART.grid }, title: { display: true, text: 'dni', color: CHART.text } },
      },
      plugins: { legend: { display: false } },
    }),
  });
}

/* ——— Koledar ——— */
const cal = { year: null, kind: 'temp' };
const cell = (color, label, text = '') => `<td style="background:${color}" title="${esc(label)}" aria-label="${esc(label)}">${text}</td>`;
const EMPTY = '<td class="klima-cell--none" title="ni podatka"></td>';
const dark = (hex) => parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11 < 140;
/** Modra = več padavin, rjava = manj; t med −1 in 1. */
const rainColor = (t) => (t >= 0 ? `rgba(37,99,235,${Math.min(1, t) * 0.9})` : `rgba(180,83,9,${Math.min(1, -t) * 0.9})`);

export async function renderCalendar(host, data, locationId, period, isCurrent) {
  host.innerHTML = '<p class="forecast-loading">Nalagam dolgi niz podatkov…</p>';
  const { full, warn } = await longSeries(data, locationId);
  if (!isCurrent()) return;
  const first = Math.max(FIRST, full.startYear);
  const lastYear = Number(full.lastKey.slice(0, 4));
  const years = Array.from({ length: lastYear - first + 1 }, (_, i) => lastYear - i);
  if (!years.includes(cal.year)) cal.year = lastYear;
  host.innerHTML = `${warn}<div class="agro-form"><label>Prikaz <select id="cal-kind"><option value="temp">temperatura</option><option value="rain">padavine</option></select></label>
    <label>Leto <select id="cal-year">${years.map((y) => `<option>${y}</option>`).join('')}</select></label></div><div id="cal-day"></div><div id="cal-heat"></div>`;
  const kindEl = host.querySelector('#cal-kind');
  const yearEl = host.querySelector('#cal-year');
  kindEl.value = cal.kind; yearEl.value = String(cal.year);

  const drawDays = () => {
    const temp = cal.kind === 'temp';
    const end = `${cal.year}-12-31` < full.lastKey ? `${cal.year}-12-31` : full.lastKey;
    const anoms = temp ? new Map(K.dailyAnomalies(full.map, `${cal.year}-01-01`, end, period).map((a) => [a.key, a.value])) : null;
    const rows = MONTHS.map((name, m) => {
      const cells = [];
      for (let d = 1; d <= 31; d++) {
        const key = `${cal.year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (d > new Date(Date.UTC(cal.year, m + 1, 0)).getUTCDate()) { cells.push('<td></td>'); continue; }
        const day = full.map.get(key);
        if (temp) {
          const a = anoms.get(key);
          cells.push(ok(a) ? cell(stripeColor(a, 8), `${date(key)}: povprečje ${num(day.tmean)} °C, odstop ${sg(a)} °C`) : EMPTY);
        } else {
          cells.push(ok(day?.p) ? cell(rainColor(day.p < 0.1 ? 0 : 0.15 + day.p / 40), `${date(key)}: ${num(day.p)} mm`) : EMPTY);
        }
      }
      return `<tr><th scope="row">${name.slice(0, 3)}</th>${cells.join('')}</tr>`;
    });
    host.querySelector('#cal-day').innerHTML = card(`Koledar ${cal.year} po dnevih`, '🗓️', `<div class="klima-scroll"><table class="klima-cal"><thead><tr><th></th>${Array.from({ length: 31 }, (_, i) => `<th>${i + 1}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>
      <p class="agro-note">${temp ? `Modra hladnejše, rdeča toplejše od normale dneva (${period[0]}–${period[1]}); polna barva pri ±8 °C.` : 'Temnejša modra pomeni več padavin (polna barva od približno 35 mm).'} Črtkana polja nimajo podatka. Vrednost se pokaže ob dotiku oziroma prehodu z miško.</p>`, SRC);
  };

  const drawHeat = () => {
    const temp = cal.kind === 'temp';
    const rows = years.map((y) => {
      const months = new Map(K.monthlyAnomalies(full.map, y, period, full.lastKey).map((m) => [m.month, m]));
      const cells = MONTHS.map((name, i) => {
        const m = months.get(i + 1);
        const v = m ? (temp ? m.anom.tmean : m.pct) : null;
        if (!ok(v)) return EMPTY;
        const star = m.partial ? '*' : '';
        const label = `${name} ${y}${m.partial ? ' (nepopoln mesec, primerjan z istimi dnevi)' : ''}: ${temp ? `${sg(v)} °C od normale` : `${num(v, 0)} % običajnih padavin`}`;
        if (temp) {
          const color = stripeColor(v, 5);
          return `<td style="background:${color};color:${dark(color) ? '#fff' : '#111'}" title="${label}">${sg(v)}${star}</td>`;
        }
        return cell(rainColor((v - 100) / 100), label, `${num(v, 0)}${star}`);
      });
      return `<tr><th scope="row">${y}</th>${cells.join('')}</tr>`;
    });
    host.querySelector('#cal-heat').innerHTML = card(temp ? 'Mesečni odstopi temperature po letih' : 'Mesečne padavine po letih (% normale)', '🟥', `<div class="klima-scroll klima-scroll--tall"><table class="klima-heat"><thead><tr><th></th>${MONTHS.map((m) => `<th>${m.slice(0, 3)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>
      <p class="agro-note">Referenca ${period[0]}–${period[1]}. * nepopoln mesec.</p>`, SRC);
  };

  kindEl.addEventListener('change', () => { cal.kind = kindEl.value; drawDays(); drawHeat(); });
  yearEl.addEventListener('change', () => { cal.year = Number(yearEl.value); drawDays(); });
  drawDays(); drawHeat();
}

/* ——— Na ta dan ——— */
let chosen = null; // 'MM-DD'

export async function renderOnThisDay(host, data, locationId, period, isCurrent) {
  host.innerHTML = '<p class="forecast-loading">Nalagam dolgi niz podatkov…</p>';
  const { full, warn } = await longSeries(data, locationId);
  if (!isCurrent()) return;
  const today = localDateKey(Date.now());
  chosen ??= today.slice(5);
  host.innerHTML = `${warn}<div class="agro-form"><label>Datum <input type="date" id="otd-date" value="2024-${chosen}" min="2024-01-01" max="2024-12-31" /></label></div><div id="otd-era"></div><div id="otd-station"><p class="forecast-loading">Nalagam meritve postaje…</p></div>`;
  let station = null;
  let stationError = '';

  const draw = () => {
    const [m, d] = chosen.split('-').map(Number);
    const title = `${d}. ${MONTHS[m - 1]}`;
    const rows = E.sameDay(full.map, chosen, full.lastKey).filter((r) => r.key >= `${Math.max(FIRST, full.startYear)}-01-01`);
    const leap = chosen === '02-29' ? '<p class="agro-status agro-status--warn">29. februar obstaja samo v prestopnih letih, zato je primerjalnih let približno štirikrat manj.</p>' : '';
    const line = (label, e, unit) => (e ? `<tr><th scope="row">${label}</th><td><strong>${num(e.value)} ${unit}</strong></td><td>${e.years.join(', ')}</td></tr>` : '');
    const refYear = rows.find((r) => Number(r.key.slice(0, 4)) >= period[0]) ?? rows.at(-1);
    const normal = refYear ? K.dayNormal(full.map, refYear.key, period) : null;
    const last = [...rows].reverse().slice(0, 10);
    host.querySelector('#otd-era').innerHTML = rows.length ? card(`${title} skozi leta`, '📆', `${leap}
      <p class="agro-line">Običajna povprečna temperatura (± ${KLIMA.dayNormalHalfWindow} dni, ${period[0]}–${period[1]}): <strong>${num(normal)} °C</strong>.</p>
      ${table(['Najbolj izrazito', 'Vrednost', 'Leto'], [line('Najtopleje', E.best(rows, 'tmax'), '°C'), line('Najhladneje', E.best(rows, 'tmin', 'min'), '°C'), line('Največ padavin', E.best(rows.filter((r) => r.p > 0), 'p'), 'mm')])}
      <h4 class="klima-sub">Zadnjih ${last.length} let</h4>${table(['Leto', 'Najnižja', 'Najvišja', 'Padavine', 'Odstop'], last.map((r) => `<tr><th scope="row">${r.key.slice(0, 4)}</th><td>${num(r.tmin)} °C</td><td>${num(r.tmax)} °C</td><td>${num(r.p)} mm</td><td>${sg(ok(normal) && ok(r.tmean) ? r.tmean - normal : null)} °C</td></tr>`))}
      <p class="agro-note">${rows.length} let od ${rows[0].key.slice(0, 4)} do ${rows.at(-1).key.slice(0, 4)}. Modelske vrednosti, ne meritve.</p>`, SRC) : '<p class="verif-msg">Za ta datum ni podatkov.</p>';

    const slot = host.querySelector('#otd-station');
    if (stationError) { slot.innerHTML = `<p class="verif-msg">Meritve postaje niso dostopne (${esc(stationError)}).</p>`; return; }
    if (!station) return;
    const mine = station.filter((x) => x.key.slice(5) === chosen && x.key < today).reverse();
    const running = chosen === today.slice(5) ? '<p class="agro-note">Današnji dan še ni zaključen, zato ga v primerjavi ni.</p>' : '';
    slot.innerHTML = card(`${title} na postaji IKOPER43`, '📡', `${mine.length ? table(['Leto', 'Najnižja', 'Najvišja', 'Padavine'], mine.map((r) => (r.tmax == null ? `<tr><th scope="row">${r.key.slice(0, 4)}</th><td colspan="3" class="muted">nepopoln dan (premalo meritev)</td></tr>` : `<tr><th scope="row">${r.key.slice(0, 4)}</th><td>${num(r.tmin)} °C</td><td>${num(r.tmax)} °C</td><td>${num(r.p)} mm</td></tr>`))) : '<p class="agro-line">Za ta datum ni meritev.</p>'}${running}
      <p class="agro-note">Meritve od 2020. Niz je prekratek za normale.</p>`, src('station', 'meritev postaje'));
  };

  host.querySelector('#otd-date').addEventListener('change', (e) => {
    if (!e.target.value) return;
    chosen = e.target.value.slice(5);
    draw();
  });
  draw();
  try {
    const { readings } = await loadStationAll();
    station = stationDays(readings, (t) => localDateKey(t.getTime()));
  } catch (err) { stationError = err.message; }
  if (isCurrent()) draw();
}
