/** Zavihka »Veter« in »Primerjave« (10E). */
import { nb } from './klima-config.js';
import { loadStationAll, loadCells, CELLS } from './klima-data.js';
import * as W from './klima-wind.js';
import * as K from './klima-stats.js';
import { localDateKey } from './alerts-engine.js';
import { CHART, baseChartOptions } from './chart-theme.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ok = (v) => v != null && Number.isFinite(v);
const num = (v, d = 1) => (ok(v) ? v.toFixed(d).replace('.', ',') : '–');
const MSHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'];
const src = (cls, text) => `<span class="agro-src agro-src--${cls}">${text}</span>`;
const STATION = `${src('station', 'meritev postaje')} ${src('calc', 'izračun')}`;
const ERA = `${src('reanalysis', 'reanaliza ERA5')} ${src('calc', 'izračun')}`;
const card = (title, icon, body, sub = '') => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${sub}</p></div></div><div class="agro-body">${nb(body)}</div></section>`;
const table = (head, rows) => `<table class="agro-tbl agro-tbl--wide"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const options = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('');

/* ——— Veter ——— */
const wsel = { year: 'all', season: 'all' };
const SEASON_MONTHS = { DJF: [12, 1, 2], MAM: [3, 4, 5], JJA: [6, 7, 8], SON: [9, 10, 11] };

function roseSvg(rose) {
  const R = 130; const c = 160;
  const max = Math.max(...rose.sectors.map((s) => s.total), 1);
  const pt = (r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return `${(c + r * Math.cos(a)).toFixed(1)},${(c + r * Math.sin(a)).toFixed(1)}`; };
  let wedges = '';
  rose.sectors.forEach((s, i) => {
    let acc = 0;
    s.parts.forEach((p, k) => {
      if (!p) return;
      const r0 = (acc / max) * R; acc += p; const r1 = (acc / max) * R;
      const a0 = i * 22.5 - 9; const a1 = i * 22.5 + 9;
      wedges += `<path d="M${pt(r0, a0)} L${pt(r1, a0)} A${r1},${r1} 0 0 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0},${r0} 0 0 0 ${pt(r0, a0)} Z" fill="${W.SPEED_CLASSES[k].color}"><title>${s.name}, ${W.SPEED_CLASSES[k].label}: ${num(p)} %</title></path>`;
    });
  });
  const rings = [0.5, 1].map((f) => `<circle cx="${c}" cy="${c}" r="${R * f}" fill="none" stroke="rgba(148,163,184,.25)"/><text x="${c + 3}" y="${c - R * f + 11}" font-size="9" fill="#94a3b8">${num(max * f, 0)} %</text>`).join('');
  const labels = [['S', 0], ['SV', 45], ['V', 90], ['JV', 135], ['J', 180], ['JZ', 225], ['Z', 270], ['SZ', 315]]
    .map(([t, d]) => { const [x, y] = pt(R + 15, d).split(','); return `<text x="${x}" y="${y}" font-size="12" fill="#94a3b8" text-anchor="middle" dominant-baseline="middle">${t}</text>`; }).join('');
  return `<svg class="klima-rose" viewBox="0 0 320 320" role="img" aria-label="Vetrovna roža; vrednosti so v preglednici">${rings}${wedges}${labels}</svg>`;
}

export async function renderWind(host, isCurrent) {
  host.innerHTML = '<p class="forecast-loading">Nalagam meritve postaje (vsa leta)…</p>';
  let readings;
  try {
    ({ readings } = await loadStationAll());
  } catch (err) {
    if (isCurrent()) host.innerHTML = `<p class="verif-msg">Meritve postaje niso dostopne (${esc(err.message)}).</p>`;
    return;
  }
  if (!isCurrent()) return;
  const dayKey = (t) => localDateKey(t.getTime());
  const tagged = readings.filter((r) => r.time instanceof Date).map((r) => ({ ...r, key: dayKey(r.time) }));
  const years = [...new Set(tagged.map((r) => r.key.slice(0, 4)))].sort().reverse();
  const perYear = W.windDays(readings, dayKey);
  host.innerHTML = `<div class="agro-form"><label>Leto <select id="w-year">${options([['all', 'vsa leta'], ...years.map((y) => [y, y])], wsel.year)}</select></label>
    <label>Sezona <select id="w-season">${options([['all', 'vse'], ['DJF', 'zima'], ['MAM', 'pomlad'], ['JJA', 'poletje'], ['SON', 'jesen']], wsel.season)}</select></label></div>
    <div id="w-rose"></div>
    ${card('Dnevi z burjo in jugom', '🌬️', `${table(['Leto', 'Burja', 'Jugo', 'Najmočnejši sunek', 'Dni z meritvami'], perYear.map((y) => `<tr><th scope="row">${y.year}</th><td>${y.bora}</td><td>${y.jugo}</td><td>${num(y.maxGust)} m/s</td><td class="muted">${y.valid}</td></tr>`).reverse())}
      <p class="agro-note">Definicija portala: dan z vsaj enim urnim sunkom ${W.WIND_DAY_GUST} m/s ali več iz smeri ${W.BORA_DIR.join('–')}° (burja) oziroma ${W.JUGO_DIR.join('–')}° (jugo). Leta z manj dnevi meritev med seboj niso neposredno primerljiva; tekoče leto še ni zaključeno.</p>`, STATION)}`;
  const draw = () => {
    const months = SEASON_MONTHS[wsel.season];
    const list = tagged.filter((r) => (wsel.year === 'all' || r.key.startsWith(wsel.year)) && (!months || months.includes(Number(r.key.slice(5, 7)))));
    const rose = W.windRose(list);
    const out = host.querySelector('#w-rose');
    if (!rose) { out.innerHTML = '<p class="verif-msg">Za ta izbor ni meritev.</p>'; return; }
    const legend = W.SPEED_CLASSES.map((s) => `<span class="klima-key"><i style="background:${s.color}"></i>${s.label}</span>`).join('');
    const rows = [...rose.sectors].sort((a, b) => b.total - a.total).slice(0, 5).map((s) => `<tr><th scope="row">${s.name}</th><td>${num(s.total)} %</td></tr>`);
    out.innerHTML = card('Vetrovna roža', '🧭', `${roseSvg(rose)}<p class="klima-legend">${legend}</p>
      <p class="agro-line">Brezvetrje (pod ${num(W.CALM_MS)} m/s): <strong>${num(rose.calm, 0)} %</strong> · povprečna hitrost <strong>${num(rose.meanSpeed)} m/s</strong> · najpogostejša smer <strong>${rose.prevailing ?? '–'}</strong>${ok(rose.meanDir) ? ` · vektorsko povprečje ${num(rose.meanDir, 0)}° (stalnost ${num(rose.R, 2)})` : ''}.</p>
      ${table(['Najpogostejše smeri', 'Delež'], rows)}
      <p class="agro-note">${rose.n.toLocaleString('sl-SI')} urnih meritev. Amaterska postaja: lega in ovire vplivajo na veter, velik delež brezvetrja je lahko tudi posledica zaklonjenega ali okvarjenega senzorja. Stalnost 0 pomeni, da ni prevladujoče smeri, 1 da veter vedno piha iz iste.</p>`, STATION);
  };
  for (const [id, key] of [['w-year', 'year'], ['w-season', 'season']]) {
    host.querySelector(`#${id}`).addEventListener('change', (e) => { wsel[key] = e.target.value; draw(); });
  }
  draw();
}

/* ——— Primerjave ——— */
const csel = { a: null, b: null };
const charts = {};
const STATS = [
  ['Povprečna temperatura', 'tmean', '°C', 1], ['Povprečna najvišja', 'tmax', '°C', 1], ['Povprečna najnižja', 'tmin', '°C', 1],
  ['Padavine', 'precip', 'mm', 0], ['Vroči dnevi (≥ 30 °C)', 'hot', 'dni', 0], ['Tropske noči (≥ 20 °C)', 'tropical', 'dni', 0],
  ['Hladni dnevi (< 0 °C)', 'frost', 'dni', 0], ['Najdaljše suho obdobje', 'drySpell', 'dni', 0],
];

function line(id, el, years, series, unit) {
  if (!window.Chart) return;
  charts[id]?.destroy();
  charts[id] = new window.Chart(el, {
    type: 'line',
    data: { labels: MSHORT, datasets: series.map((d, i) => ({ label: String(years[i]), data: d, borderColor: ['#f59e0b', '#38bdf8'][i], backgroundColor: ['#f59e0b', '#38bdf8'][i], borderWidth: 2, pointRadius: 2 })) },
    options: baseChartOptions({
      scales: {
        x: { ticks: { color: CHART.text, font: { size: 10 } }, grid: { color: CHART.grid } },
        y: { ticks: { color: CHART.text }, grid: { color: CHART.grid }, title: { display: true, text: unit, color: CHART.text } },
      },
    }),
  });
}

export function renderCompare(host, data) {
  const lastYear = Number(data.lastKey.slice(0, 4));
  const first = data.startYear;
  const years = Array.from({ length: lastYear - first + 1 }, (_, i) => lastYear - i);
  if (!years.includes(csel.a)) csel.a = lastYear;
  if (!years.includes(csel.b)) csel.b = lastYear - 1;
  const lastFull = data.lastKey.endsWith('12-31') ? lastYear : lastYear - 1;
  const range = [lastFull - 9, lastFull];
  host.innerHTML = `<div class="agro-form"><label>Leto A <select id="c-a">${options(years.map((y) => [y, y]), csel.a)}</select></label><label>Leto B <select id="c-b">${options(years.map((y) => [y, y]), csel.b)}</select></label></div><div id="c-years"></div>
    ${card('Obala in Kras', '🗺️', `<p class="agro-line">Primerjava povprečij ${range[0]}–${range[1]} med dvema mrežnima celicama ERA5.</p>
      <p class="klima-actions"><button type="button" id="c-load" class="fw-toggle__btn">Naloži primerjavo</button></p><div id="c-cells" aria-live="polite"></div>
      <p class="agro-note">Reanaliza ima mrežo približno 25 km: ${CELLS.map((c) => `<strong>${c.label.toLowerCase()}</strong> zajema ${c.places}`).join('; ')}. Za kraje znotraj iste celice razlik ne prikazujemo, ker jih podatki ne poznajo. Višinska prilagoditev je izklopljena. Vrednosti niso meritve; Slavnik je v resnici precej hladnejši od povprečja svoje celice.</p>`, ERA)}
    ${card('Morje', '🌊', '<p class="agro-line">Klimatologije temperature morja ne prikazujemo: v uporabljenem viru ni dovolj dolgega zgodovinskega niza, da bi izračunali normalo.</p>')}`;

  const draw = () => {
    const pair = [csel.a, csel.b];
    const partial = pair.includes(lastYear) && lastFull < lastYear;
    const cut = data.lastKey.slice(5) === '02-29' ? '02-28' : data.lastKey.slice(5);
    const stats = pair.map((y) => K.periodStats(data.map, `${y}-01-01`, partial ? `${y}-${cut}` : `${y}-12-31`));
    const warn = partial ? `<p class="agro-status agro-status--warn">Leto ${lastYear} še ni zaključeno, zato obe leti primerjamo samo od 1. 1. do ${Number(cut.slice(3))}. ${Number(cut.slice(0, 2))}.</p>` : '';
    const rows = STATS.map(([label, key, unit, d]) => {
      const [a, b] = stats.map((s) => s[key]);
      const diff = ok(a) && ok(b) ? a - b : null;
      return `<tr><th scope="row">${label}</th><td>${num(a, d)}</td><td>${num(b, d)}</td><td class="muted">${ok(diff) ? `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${num(Math.abs(diff), d)} ${unit}` : '–'}</td></tr>`;
    });
    const monthly = (field) => pair.map((y) => MSHORT.map((_, m) => {
      const w = K.monthRange(y, m + 1);
      return w.to <= data.lastKey ? K.periodStats(data.map, w.from, w.to)[field] : null;
    }));
    host.querySelector('#c-years').innerHTML = card(`${csel.a} proti ${csel.b}`, '⚖️', `${warn}${table(['', csel.a, csel.b, 'Razlika'], rows)}
      <h4 class="klima-sub">Temperatura po mesecih</h4><div class="agro-chart"><canvas id="c-t" role="img" aria-label="Mesečna temperatura obeh let"></canvas></div>
      <h4 class="klima-sub">Padavine po mesecih</h4><div class="agro-chart"><canvas id="c-p" role="img" aria-label="Mesečne padavine obeh let"></canvas></div>
      <p class="agro-note">V grafih so samo zaključeni meseci.</p>`, ERA);
    line('t', host.querySelector('#c-t'), pair, monthly('tmean'), '°C');
    line('p', host.querySelector('#c-p'), pair, monthly('precip'), 'mm');
  };
  for (const [id, key] of [['c-a', 'a'], ['c-b', 'b']]) {
    host.querySelector(`#${id}`).addEventListener('change', (e) => { csel[key] = Number(e.target.value); draw(); });
  }
  draw();

  const button = host.querySelector('#c-load');
  button.addEventListener('click', async () => {
    const out = host.querySelector('#c-cells');
    button.disabled = true;
    out.innerHTML = '<p class="forecast-loading">Nalagam…</p>';
    try {
      const cells = await loadCells(...range);
      const per = cells.map((c) => {
        const ys = [];
        for (let y = range[0]; y <= range[1]; y++) ys.push(K.periodStats(c.map, `${y}-01-01`, `${y}-12-31`));
        return (key) => { const v = ys.map((s) => s[key]).filter(ok); return v.length === ys.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      });
      out.innerHTML = table(['Letno povprečje', ...cells.map((c) => c.label)], STATS.map(([label, key, unit]) => `<tr><th scope="row">${label}</th>${per.map((f) => `<td>${num(f(key), key === 'precip' ? 0 : 1)} ${unit}</td>`).join('')}</tr>`));
      button.hidden = true;
    } catch (err) {
      out.innerHTML = `<p class="verif-msg">Primerjave ni mogoče naložiti (${esc(err.message)}).</p>`;
      button.disabled = false;
    }
  });
}
