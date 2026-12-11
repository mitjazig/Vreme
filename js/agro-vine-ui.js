/** Zavihek »Vinogradništvo« (9C-2). */
import { AGRO } from './agro-config.js';
import * as V from './agro-vine.js';
import { hourlyMedian, taskWindows, WORK } from './agro-olive.js';
import { frostNights } from './agro-frost.js';
import { addDays, waterBalance, sumPeriod, dryStreak } from './agro-water.js';
import { localHour } from './alerts-engine.js';
import { DATA } from './verif-config.js';
import { nb } from './klima-config.js';

const ok = (v) => v != null && Number.isFinite(v);
const f1 = (v) => (ok(v) ? v.toFixed(1).replace('.', ',') : '–');
const f0 = (v) => (ok(v) ? String(Math.round(v)) : '–');
const day = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', month: 'numeric' });
const short = (k) => `${Number(k.slice(8))}. ${Number(k.slice(5, 7))}.`;
const src = (k) => `<span class="agro-src agro-src--${AGRO.sources[k].cls}">${AGRO.sources[k].label}</span>`;
const card = (title, icon, body, srcHtml) => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${srcHtml}</p></div></div><div class="agro-body">${nb(body)}</div></section>`;
const link = (url, text) => `<a class="inline-link" href="${url}" target="_blank" rel="noopener">${text}</a>`;

const PREF = 'vreme-vine';
function prefs() {
  try { return JSON.parse(localStorage.getItem(PREF)) ?? {}; } catch { return {}; }
}
function setPref(key, value) {
  try { localStorage.setItem(PREF, JSON.stringify({ ...prefs(), [key]: value })); } catch { /* zasebni način */ }
  state[key] = value;
}
const state = {};
const check = (key, label) => `<label class="vine-check"><input type="checkbox" data-vine="${key}"${state[key] ? ' checked' : ''}> ${label}</label>`;

let hourlyPromise = null;
let hourlyAt = 0;
/** En urni zahtevek (14 dni nazaj + 3 naprej) za oidij, botritis in peronosporo; šele ob odprtju zavihka. */
function loadHourly() {
  if (hourlyPromise && Date.now() - hourlyAt < 3600_000) return hourlyPromise;
  const params = new URLSearchParams({ latitude: DATA.lat, longitude: DATA.lon, hourly: 'temperature_2m,relative_humidity_2m,precipitation', past_days: '14', forecast_days: '4', timezone: 'UTC' });
  hourlyAt = Date.now();
  hourlyPromise = fetch(`https://api.open-meteo.com/v1/forecast?${params}`).then(async (res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { hourly: h } = await res.json();
    return h.time.map((t, i) => ({ t: Date.parse(`${t}Z`), temp: h.temperature_2m[i], rh: h.relative_humidity_2m[i], precip: h.precipitation[i] }));
  });
  hourlyPromise.catch(() => { hourlyPromise = null; });
  return hourlyPromise;
}

function heatCard(d) {
  const w = V.winkler(d.days, d.todayKey);
  const h = V.huglin(d.days, d.todayKey);
  const row = (name, x, extra) => {
    if (x.status === 'before') return `<tr><th scope="row">${name}</th><td colspan="2" class="muted">sezona se začne 1. 4.</td></tr>`;
    const period = `${short(x.from)}–${short(x.to)}${x.status === 'running' ? ' (v teku)' : ''}`;
    return `<tr><th scope="row">${name}</th><td>${x.complete ? `<strong>${f0(x.total)}</strong>${extra}` : '<span class="muted">premalo podatkov</span>'}</td><td>${period}</td></tr>`;
  };
  return card('Toplota v sezoni', '☀️', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th>Indeks</th><th>Vrednost</th><th>Obdobje</th></tr></thead><tbody>
    ${row('Winkler', w, w.region ? ` °C·dan · razred ${w.region}` : ' °C·dan')}${row('Huglin', h, '')}</tbody></table>
    <p class="agro-note">${link('https://en.wikipedia.org/wiki/Winkler_index', 'Winkler')}: vsota povprečnih dnevnih temperatur nad 10 °C; razredi I (najhladnejši) do V, določeni šele po koncu sezone. ${link('https://en.wikipedia.org/wiki/Huglin_index', 'Huglin')} dodatno upošteva najvišje temperature (k = ${String(V.HUGLIN_K).replace('.', ',')}); razreda ne navajamo. Podatki veljajo za Rakitovec (547 m), v nižjih vinogradih je topleje.</p>`, `${src('calc')} ${src('station')} ${src('reanalysis')}`);
}

function frostCard(d) {
  const rows = frostNights(d.hourlyModels, d.now).map((n) => {
    const label = `${short(n.key)}–${short(addDays(n.key, 1))}`;
    if (n.status !== 'ok') return `<tr><th scope="row">${label}</th><td colspan="2" class="muted">ni ocene</td></tr>`;
    const risk = !state.budburst ? '<span class="muted">trta v mirovanju</span>'
      : n.tmin <= 0 ? '<span class="agro-neg">nevarnost pozebe</span>' : n.tmin <= 2 ? '<span class="agro-near">blizu ničle</span>' : 'brez nevarnosti';
    return `<tr><th scope="row">${label}</th><td><strong>${f1(n.tmin)} °C</strong></td><td>${risk}</td></tr>`;
  }).join('');
  return card('Pozeba', '❄️', `${check('budburst', 'Trta je že brstela')}
    <table class="agro-tbl agro-tbl--wide"><thead><tr><th>Noč</th><th>Najnižja T</th><th>Za trto</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="agro-note">Pravilo portala za brstečo trto: pri 0 °C ali manj nevarnost, do 2 °C »blizu ničle«. Razvojne faze iz datuma ne ugibamo, označite jo sami.</p>`, `${src('model')} ${src('calc')}`);
}

function waterCard(d) {
  const w = V.winkler(d.days, d.todayKey);
  const rain = w.status === 'before' ? null : d.days.filter((x) => x.key >= w.from && x.key <= w.to && ok(x.p));
  const sum = rain && rain.length >= w.expected * 0.95 ? rain.reduce((s, x) => s + x.p, 0) : null;
  const rows = [30, 90].map((n) => {
    const p = sumPeriod(d.days, d.yesterday, n, 'p');
    const b = waterBalance(d.days, d.yesterday, n);
    return `<tr><th scope="row">${n} dni</th><td>${p.enough ? `${f0(p.value)} mm` : '–'}</td><td>${b.enough ? `<strong class="${b.balance < 0 ? 'agro-neg' : 'agro-pos'}">${b.balance >= 0 ? '+' : '−'}${f0(Math.abs(b.balance))} mm</strong>` : '–'}</td></tr>`;
  }).join('');
  const dry = dryStreak(d.days, d.yesterday, 90);
  return card('Voda in suša', '💧', `<p class="agro-line">Padavine v sezoni (od 1. 4.): <strong>${sum == null ? '–' : `${f0(sum)} mm`}</strong> · trenutno brez dežja: <strong>${dry.endedByMissing && dry.current === 0 ? '–' : `${dry.current} dni`}</strong></p>
    <table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>Padavine</th><th>Padavine − ET₀</th></tr></thead><tbody>${rows}</tbody></table>`, `${src('calc')} ${src('station')} ${src('reanalysis')}`);
}

function diseaseCards(d, hours) {
  const note = '<p class="agro-note"><strong>To ni diagnoza.</strong> Vremenski pogoji ne pomenijo, da je okužba prisotna. Preglejte trto in spremljajte obvestila kmetijske svetovalne službe. Nasvetov za škropljenje ne dajemo.</p>';
  if (!V.inSeason(d.todayKey)) {
    return card('Bolezni trte', '🍇', '<p class="agro-line">Zunaj rastne sezone (april–oktober) razmer za peronosporo, oidij in sivo plesen ne ocenjujemo.</p>', src('calc'));
  }
  if (!hours) return card('Bolezni trte', '🍇', '<p class="forecast-loading">Nalagam urne podatke…</p>', src('model'));
  if (hours.error) return card('Bolezni trte', '🍇', `<p class="verif-msg">Urnih podatkov ni mogoče naložiti (${hours.error}). To ne pomeni, da nevarnosti ni.</p>`, src('model'));
  const past = addDays(d.todayKey, -14);
  const downy = V.downyDays(hours).filter((k) => k >= addDays(d.todayKey, -7));
  const pow = V.powderyDays(hours, past, d.yesterday);
  const botPast = V.botrytisHours(hours, addDays(d.todayKey, -7), d.yesterday);
  const botNext = V.botrytisHours(hours, d.todayKey, addDays(d.todayKey, 2));
  const met = downy.length
    ? `Vremenska pogoja (10 mm v 48 urah pri vsaj 10 °C) sta bila oziroma bosta izpolnjena: <strong>${downy.map(day).join(', ')}</strong>.`
    : 'V zadnjem tednu in naslednjih 3 dneh vremenska pogoja (10 mm v 48 urah pri vsaj 10 °C) nista izpolnjena.';
  return `${card('Peronospora', '🍃', `${check('shoots', 'Poganjki so dolgi vsaj 10 cm')}
      <p class="agro-line">${met}</p>
      <p class="agro-line">${downy.length ? (state.shoots ? '<span class="agro-near">Izpolnjeni so vsi trije pogoji pravila »3×10« za primarno okužbo.</span>' : 'Brez dovolj dolgih poganjkov pravilo »3×10« ni izpolnjeno.') : ''}</p>
      <p class="agro-note">${link('https://www.agric.wa.gov.au/table-grapes/downy-mildew-grapevines?page=0%2C2', 'Pravilo »3×10«')} velja za primarne okužbe.</p>`, `${src('model')} ${src('calc')}`)}
    ${card('Oidij', '🌤️', `<p class="agro-line">Dnevi z vsaj 6 urami med 21 in 30 °C v zadnjih 14 dneh: <strong>${pow.have >= 11 ? pow.count : '–'}</strong></p>
      <p class="agro-note">Samo temperaturni pogoj iz modela ${link('https://ipm.ucanr.edu/DISEASE/DATABASE/grapepowderymildew.html', 'Gubler–Thomas (UC IPM)')}, ne celoten model.</p>`, `${src('model')} ${src('calc')}`)}
    ${card('Siva plesen (botritis)', '🌫️', `<p class="agro-line">Vlažne ure pri 15–20 °C: zadnjih 7 dni <strong>${botPast.have >= 130 ? `${botPast.total}</strong> (najdlje zapored ${botPast.longest} h)` : '–</strong>'} · naslednji 3 dnevi <strong>${botNext.have >= 60 ? botNext.total : '–'}</strong></p>
      <p class="agro-note">Omočenosti grozdja ne merimo; kot <strong>nadomestek</strong> štejemo ure z dežjem ali vlago vsaj 90 %. Stopnje tveganja zato ne določamo (${link('https://ipm.ucanr.edu/DISEASE/DATABASE/grapebotrytis.html', 'model UC IPM')}).</p>`, `${src('model')} ${src('calc')}`)}
    ${note}`;
}

function taskCard(d) {
  const hours = hourlyMedian(d.hourlyModels);
  const text = (w) => (w.status === 'ok' ? `<strong>${localHour(w.from)}–${localHour(w.to)} h</strong>` : w.status === 'none' ? 'ni primernega okna' : w.status === 'past' ? '<span class="muted">dan je mimo</span>' : '<span class="muted">ni ocene</span>');
  const per = V.VINE_TASKS.map((t) => ({ t, w: taskWindows(hours, d.now, t) }));
  const rows = per[0].w.map((x, i) => `<tr><th scope="row">${day(x.key)}</th>${per.map((p) => `<td>${text(p.w[i])}</td>`).join('')}</tr>`).join('');
  return card('Okna za opravila', '🧺', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th></th>${V.VINE_TASKS.map((t) => `<th>${t.label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    <p class="agro-note">Najdaljše primerno okno med ${WORK.fromHour}. in ${WORK.toHour}. uro, vsaj ${WORK.minHours} ure. Pravila portala: ${V.VINE_TASKS.map((t) => `<strong>${t.label.toLowerCase()}</strong> ${t.text}`).join('; ')}. Zrelosti grozdja ne upoštevajo.</p>`, `${src('model')} ${src('calc')}`);
}

/** Nariše zavihek v `el`; urne podatke za bolezni naloži sproti. */
export function mountVine(el, d) {
  Object.assign(state, prefs());
  let hours = null;
  const draw = () => {
    el.innerHTML = `${d.hourlyModels ? `${frostCard(d)}${taskCard(d)}` : '<p class="verif-msg">Urne napovedi ni na voljo, zato pozebe in oken za opravila ni mogoče oceniti. To ne pomeni, da nevarnosti ni.</p>'}
      <div class="agro-grid">${heatCard(d)}${waterCard(d)}</div>${diseaseCards(d, hours)}`;
  };
  el.onchange = (e) => {
    const key = e.target.dataset?.vine;
    if (key) { setPref(key, e.target.checked); draw(); }
  };
  draw();
  if (V.inSeason(d.todayKey)) {
    loadHourly().then((h) => { hours = h; }, (err) => { hours = { error: err.message }; }).then(draw);
  }
}
