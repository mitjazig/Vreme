/** Zavihek »Povzetek«: besedilo, izvoz CSV/JSON/PNG in poročilo za tisk (10F). */
import { KLIMA, nb } from './klima-config.js';
import * as B from './klima-brief.js';

const ok = (v) => v != null && Number.isFinite(v);
const num = (v, d = 1) => (ok(v) ? v.toFixed(d).replace('.', ',') : '–');
const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
const src = (cls, text) => `<span class="agro-src agro-src--${cls}">${text}</span>`;
const SRC = `${src('reanalysis', 'reanaliza ERA5')} ${src('calc', 'izračun')}`;
const sel = { year: null, month: null }; // month 0 = celo leto
const ROWS = [
  ['Povprečna temperatura', 'tmean', '°C', 1], ['Povprečna najvišja', 'tmax', '°C', 1], ['Povprečna najnižja', 'tmin', '°C', 1],
  ['Padavine', 'precip', 'mm', 0], ['Vroči dnevi (≥ 30 °C)', 'hot', 'dni', 0], ['Tropske noči (≥ 20 °C)', 'tropical', 'dni', 0],
  ['Hladni dnevi (< 0 °C)', 'frost', 'dni', 0], ['Dnevi s padavinami (≥ 1 mm)', 'wetDays', 'dni', 0], ['Najdaljše suho obdobje', 'drySpell', 'dni', 0],
];

function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Slika povzetka 1200 px; višina po besedilu. */
function summaryImage(brief, meta) {
  const W = 1200; const pad = 50;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  const font = (px, bold) => `${bold ? '700 ' : ''}${px}px 'DM Sans', system-ui, sans-serif`;
  const wrap = (text, f) => {
    c.font = f;
    const lines = [''];
    for (const word of text.split(' ')) {
      const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (c.measureText(next).width > W - 2 * pad && lines.at(-1)) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    return lines;
  };
  const blocks = [
    ...wrap(`${brief.title} – ${meta.lokacija}`, font(40, true)).map((t) => [t, font(40, true), '#e2e8f0', 52]),
    ['', font(10), '#000', 20],
    ...brief.sentences.flatMap((s) => [...wrap(s, font(28)).map((t) => [t, font(28), '#e2e8f0', 40]), ['', font(10), '#000', 12]]),
    ...wrap(`Vir: ${meta.vir}, ${meta.licenca}. Modelski podatki, ne meritve.`, font(20)).map((t) => [t, font(20), '#94a3b8', 30]),
    [`Referenčno obdobje ${meta.referencno_obdobje} · ${meta.portal}`, font(20), '#94a3b8', 30],
  ];
  canvas.width = W;
  canvas.height = blocks.reduce((h, b) => h + b[3], 2 * pad);
  c.fillStyle = '#0b1220'; c.fillRect(0, 0, W, canvas.height);
  c.textBaseline = 'top';
  let y = pad;
  for (const [text, f, color, h] of blocks) { c.font = f; c.fillStyle = color; c.fillText(text, pad, y); y += h; }
  return canvas;
}

export function renderSummary(host, data, locationId, period) {
  const location = KLIMA.locations[locationId];
  const lastYear = Number(data.lastKey.slice(0, 4));
  const first = data.startYear;
  if (sel.year == null || sel.year < first || sel.year > lastYear) {
    // privzeto zadnji zaključen mesec
    const m = Number(data.lastKey.slice(5, 7)) - 1;
    sel.year = m ? lastYear : lastYear - 1;
    sel.month = m || 12;
  }
  const years = Array.from({ length: lastYear - first + 1 }, (_, i) => lastYear - i);
  host.innerHTML = `<div class="agro-form klima-noprint"><label>Obdobje <select id="s-month"><option value="0">celo leto</option>${MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></label>
    <label>Leto <select id="s-year">${years.map((y) => `<option>${y}</option>`).join('')}</select></label></div><div id="s-out"></div>`;
  const monthEl = host.querySelector('#s-month');
  const yearEl = host.querySelector('#s-year');
  monthEl.value = String(sel.month); yearEl.value = String(sel.year);

  const draw = () => {
    const out = host.querySelector('#s-out');
    const win = B.briefWindow(sel.year, sel.month, data.lastKey);
    if (!win) { out.innerHTML = '<p class="verif-msg">Za to obdobje še ni podatkov.</p>'; return; }
    const brief = B.makeBrief(data.map, win, period, first);
    const meta = B.metadata({ location, win, period, generated: new Date().toLocaleString('sl-SI') });
    const { cur, ref } = brief.compare;
    const rows = ROWS.map(([label, key, unit, d]) => `<tr><th scope="row">${label}</th><td>${num(cur[key], d)} ${unit}</td><td class="muted">${num(ref.norm[key], 1)} ${unit}</td></tr>`).join('');
    out.innerHTML = `<section class="card agro-card" id="klima-report"><div class="card__head"><span class="card__icon" aria-hidden="true">📝</span><div><h3 class="card__title">Klimatološki povzetek: ${brief.title}</h3><p class="card__desc">${SRC} ${location.label}</p></div></div>
      <div class="agro-body">${nb(`${brief.sentences.map((s) => `<p class="agro-line">${s}</p>`).join('')}
      <table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>Obdobje</th><th>Normala ${period[0]}–${period[1]}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="agro-note">Obdobje ${win.from.split('-').reverse().map(Number).join('. ')} – ${win.to.split('-').reverse().map(Number).join('. ')}. Vir: ${meta.vir}, ${meta.licenca}. Vrednosti so modelska reanaliza, ne meritve. Ustvarjeno ${meta.ustvarjeno}.</p>`)}</div></section>
      <p class="klima-actions klima-noprint"><button type="button" class="fw-toggle__btn" data-export="csv">CSV</button><button type="button" class="fw-toggle__btn" data-export="json">JSON</button><button type="button" class="fw-toggle__btn" data-export="png">Slika PNG</button><button type="button" class="fw-toggle__btn" data-export="print">Natisni poročilo</button><span class="klima-lbl" role="status" id="s-msg"></span></p>`;
    const base = `klima-${locationId}-${sel.year}${sel.month ? `-${String(sel.month).padStart(2, '0')}` : ''}`;
    out.querySelectorAll('[data-export]').forEach((btn) => btn.addEventListener('click', () => {
      const kind = btn.dataset.export;
      const daily = B.dailyRows(data.map, win);
      // BOM, da Excel pravilno prebere šumnike
      if (kind === 'csv') download(`${base}.csv`, new Blob([`﻿${B.toCsv(meta, daily)}`], { type: 'text/csv;charset=utf-8' }));
      else if (kind === 'json') download(`${base}.json`, new Blob([B.toJson(meta, brief, daily)], { type: 'application/json' }));
      else if (kind === 'png') {
        summaryImage(brief, meta).toBlob((blob) => {
          if (blob) download(`${base}.png`, blob);
          else out.querySelector('#s-msg').textContent = 'Slike ni mogoče ustvariti.';
        }, 'image/png');
      } else window.print();
    }));
  };
  monthEl.addEventListener('change', () => { sel.month = Number(monthEl.value); draw(); });
  yearEl.addEventListener('change', () => { sel.year = Number(yearEl.value); draw(); });
  draw();
}
