/**
 * Kratek podnebni pregled na domači strani. Zgodovinskih podatkov ne nalaga sam:
 * uporabi že naložene (začasna hramba) ali jih naloži šele na klik.
 */
import { KLIMA, nb } from './klima-config.js';
import { loadEra5, peekEra5 } from './klima-data.js';
import { compare, toDateWindows } from './klima-stats.js';
import { sameDay, best } from './klima-events.js';
import { localDateKey } from './alerts-engine.js';

const ok = (v) => v != null && Number.isFinite(v);
const num = (v, d = 1) => v.toFixed(d).replace('.', ',');
const sg = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), d)}`;
const date = (k) => { const [y, m, d] = k.split('-').map(Number); return `${d}. ${m}. ${y}`; };

function html(data) {
  const period = KLIMA.defaultPeriod;
  const c = compare(data.map, toDateWindows(data.lastKey).month, period);
  const lines = [
    `Ta mesec (do ${date(data.lastKey)}, ${c.cur.days} dni): temperatura <strong>${ok(c.anom.tmean) ? `${sg(c.anom.tmean)} °C` : '–'}</strong> od normale, padavine <strong>${ok(c.pct) ? `${num(c.pct, 0)} %` : '–'}</strong> običajnih.`,
  ];
  // možen rekord: zadnji dan s podatki proti istemu datumu v prejšnjih letih
  // december pred začetkom niza (potreben za meteorološko zimo) ne šteje
  const from = `${data.startYear}-01-01`;
  const days = sameDay(data.map, data.lastKey.slice(5), data.lastKey).filter((d) => d.key >= from);
  const last = days.at(-1);
  const before = days.slice(0, -1);
  if (last && before.length >= 20) {
    const hi = best(before, 'tmax'); const lo = best(before, 'tmin', 'min');
    if (hi && last.tmax > hi.value) lines.push(`Možen rekord: ${date(last.key)} je bil z ${num(last.tmax)} °C najtoplejši tak dan od ${before[0].key.slice(0, 4)}.`);
    if (lo && last.tmin < lo.value) lines.push(`Možen rekord: ${date(last.key)} je bil z ${num(last.tmin)} °C najhladnejši tak dan od ${before[0].key.slice(0, 4)}.`);
  }
  const today = localDateKey(Date.now());
  const past = sameDay(data.map, today.slice(5), data.lastKey).filter((d) => d.key >= from && d.key < today);
  const hi = best(past, 'tmax'); const lo = best(past, 'tmin', 'min');
  if (hi && lo) lines.push(`Na današnji dan od ${past[0].key.slice(0, 4)}: najtopleje ${num(hi.value)} °C (${hi.years.join(', ')}), najhladneje ${num(lo.value)} °C (${lo.years.join(', ')}).`);
  return nb(`${lines.map((l) => `<p class="agro-line">${l}</p>`).join('')}
    <p class="agro-note">Reanaliza ERA5 za Rakitovec, normala ${period[0]}–${period[1]}. Modelski podatki, ne meritve. <a class="inline-link" href="./klima.html">Klimatološki observatorij</a></p>`);
}

function init() {
  const body = document.getElementById('klima-home');
  if (!body) return;
  const cached = peekEra5(KLIMA.defaultLocation);
  if (cached) { body.innerHTML = html(cached); return; }
  const button = body.querySelector('button');
  button?.addEventListener('click', async () => {
    const msg = body.querySelector('[role="status"]');
    button.disabled = true;
    msg.textContent = 'Nalagam…';
    try {
      body.innerHTML = html(await loadEra5(KLIMA.defaultLocation, KLIMA.defaultPeriod[0]));
    } catch (err) {
      msg.textContent = `Podatkov ni mogoče naložiti (${err.message}).`;
      button.disabled = false;
    }
  });
}
init();
