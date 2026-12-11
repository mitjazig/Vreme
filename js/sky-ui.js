/** Prikaz strani »Sonce, Luna in nebo« (zavihki Pregled, Sonce, Luna). Zavihek se izriše šele ob odprtju. */
import { A, TZ, DAY, localDateKey, zonedMs, addDays, position, dayPath, compass } from './sky-core.js';
import { sunDay, upcomingSeasons, yearDayLengths } from './sky-sun.js';
import { moonDay, moonState, moonAge, nextQuarters, nextApsides } from './sky-moon.js';
import { CHART, baseChartOptions } from './chart-theme.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (opts) => {
  const f = new Intl.DateTimeFormat('sl-SI', { timeZone: TZ, ...opts });
  return (d) => (d ? f.format(d) : '—');
};
const clock = fmt({ hour: '2-digit', minute: '2-digit' });
/** Čas, zaokrožen na najbližjo minuto (kot v efemeridah). */
const hm = (d) => (d ? clock(new Date(Math.round(d.getTime() / 60_000) * 60_000)) : '—');
const dayMonth = fmt({ day: 'numeric', month: 'long' });
const fullDate = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dateTime = (d) => `${fmt({ weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })(d)} ob ${hm(d)}`;
const num = (v, digits = 0) => v.toLocaleString('sl-SI', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const deg = (v) => (v == null ? '—' : `${num(v, 1)}°`);
const km = (v) => `${num(Math.round(v / 100) * 100)} km`;
const direction = (az) => (az == null ? '' : ` · ${compass(az)} (${num(az)}°)`);

function duration(min) {
  if (min == null) return '—';
  const total = Math.round(min);
  return `${Math.floor(total / 60)} h ${total % 60} min`;
}
function change(min) {
  if (min == null) return '—';
  const s = Math.round(Math.abs(min) * 60);
  if (!s) return 'enako kot dan prej';
  const m = Math.floor(s / 60);
  return `${min > 0 ? '+' : '−'}${m ? `${m} min ` : ''}${s % 60} s`;
}
const range = (r) => (r ? `${hm(r.from)} – ${hm(r.to)}` : '—');

const table = (rows) => `<table class="agro-tbl"><tbody>${rows
  .map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`)
  .join('')}</tbody></table>`;

const card = (icon, tone, title, desc, body, cls = '') => `
  <section class="card agro-card ${cls}">
    <div class="card__head">
      <span class="card__icon" style="--tone:${tone}" aria-hidden="true">${icon}</span>
      <div><h2 class="card__title">${title}</h2>${desc ? `<p class="card__desc">${desc}</p>` : ''}</div>
    </div>
    <div class="agro-body">${body}</div>
  </section>`;

/** Oblika Lune za severno poloblo (rastoča je osvetljena na desni). */
export function moonSvg(illumination, waxing, size = 96) {
  const rx = Math.abs(1 - 2 * illumination) * 50;
  const lit = `M50 0 A50 50 0 0 1 50 100 A${rx.toFixed(2)} 50 0 0 ${illumination < 0.5 ? 0 : 1} 50 0Z`;
  return `<svg class="sky-moon" width="${size}" height="${size}" viewBox="-2 -2 104 104" role="img" aria-label="Osvetljenost ${num(illumination * 100)} %">
    <circle cx="50" cy="50" r="50" class="sky-moon__dark"/>
    <path d="${lit}" class="sky-moon__lit"${waxing ? '' : ' transform="translate(100 0) scale(-1 1)"'}/>
  </svg>`;
}

/** Trenutek, za katerega veljajo »trenutne« vrednosti: zdaj za danes, sicer poldne izbranega dne. */
function reference(dateKey) {
  const today = localDateKey(Date.now()) === dateKey;
  return { today, at: today ? new Date() : new Date(zonedMs(dateKey, 12)) };
}

const nowCells = (body, loc, at) => {
  const p = position(body, loc, at);
  return `<span data-now="${body}-alt">${deg(p.altitude)}</span> · azimut <span data-now="${body}-az">${deg(p.azimuth)} ${compass(p.azimuth)}</span>`;
};

/** Osveži samo trenutno višino in azimut (brez ponovnega izrisa). */
export function updateNow(root, { loc, dateKey }) {
  const { today, at } = reference(dateKey);
  if (!today) return;
  for (const body of [A.Body.Sun, A.Body.Moon]) {
    const alt = root.querySelector(`[data-now="${body}-alt"]`);
    if (!alt) continue;
    const p = position(body, loc, at);
    alt.textContent = deg(p.altitude);
    root.querySelector(`[data-now="${body}-az"]`).textContent = `${deg(p.azimuth)} ${compass(p.azimuth)}`;
  }
}

/* ————— Pregled ————— */

/** Prihajajoči dogodki od danes naprej. */
function upcoming(loc, now) {
  const today = localDateKey(now.getTime());
  const events = [];
  for (const key of [today, addDays(today, 1)]) {
    const s = sunDay(loc, key);
    const m = moonDay(loc, key);
    events.push(
      { time: s.rise, label: '☀️ Sončni vzhod' },
      { time: s.set, label: '🌇 Sončni zahod' },
      { time: s.twilight.astronomical.dusk, label: '🌌 Konec astronomskega somraka' },
      { time: m.rise, label: '🌙 Lunin vzhod' },
      { time: m.set, label: '🌙 Lunin zahod' },
    );
  }
  const soon = events.filter((e) => e.time && e.time > now && e.time - now < DAY).sort((a, b) => a.time - b.time);
  const q = nextQuarters(now, 1)[0];
  const season = upcomingSeasons(now, 1)[0];
  const later = [{ time: q.time, label: `${q.emoji} ${q.name}` }, { time: season.time, label: `🌍 ${season.name}` }]
    .sort((a, b) => a.time - b.time);
  return { soon, later };
}

function overview({ loc, dateKey }) {
  const s = sunDay(loc, dateKey);
  const m = moonDay(loc, dateKey);
  const { today, at } = reference(dateKey);
  const state = moonState(at);
  const { soon, later } = upcoming(loc, new Date());
  const list = (events) => table(events.map((e) => [e.label, dateTime(e.time)]));
  return `<div class="agro-grid">
    ${card('☀️', '#f59e0b', 'Sonce', fullDate(at), `
      <p class="agro-big">${duration(s.dayMinutes)} <span class="agro-big__lbl">dolžina dneva (${change(s.dayChangeMinutes)})</span></p>
      ${table([
        ['Vzhod', hm(s.rise) + direction(s.riseAzimuth)],
        ['Poldan', `${hm(s.noon)} · višina ${deg(s.noonAltitude)}`],
        ['Zahod', hm(s.set) + direction(s.setAzimuth)],
        [today ? 'Višina zdaj' : 'Višina ob 12:00', nowCells(A.Body.Sun, loc, at)],
      ])}`)}
    ${card('🌙', '#a78bfa', 'Luna', state.name, `
      <div class="sky-moonrow">${moonSvg(state.illumination, state.waxing)}
        <p class="agro-big">${num(state.illumination * 100)} % <span class="agro-big__lbl">osvetljena · ${state.waxing ? 'rastoča' : 'pojemajoča'}</span></p>
      </div>
      ${table([
        ['Vzhod', m.rise ? hm(m.rise) + direction(m.riseAzimuth) : 'ta dan ne vzide'],
        ['Zahod', m.set ? hm(m.set) + direction(m.setAzimuth) : 'ta dan ne zaide'],
        [today ? 'Višina zdaj' : 'Višina ob 12:00', nowCells(A.Body.Moon, loc, at)],
      ])}`)}
    ${card('⏭️', '#38bdf8', 'Naslednjih 24 ur', 'od tega trenutka', soon.length ? list(soon) : '<p class="agro-note">Ni dogodkov.</p>')}
    ${card('🗓️', '#4ade80', 'Kmalu', '', list(later))}
  </div>`;
}

/* ————— Grafi ————— */

function pathCard(body, title) {
  return card('📈', '#38bdf8', title, 'Višina nad obzorjem skozi dan; z drsnikom izberi uro', `
    <div class="agro-chart"><canvas data-chart="path" aria-label="${title}" role="img"></canvas></div>
    <label class="sky-slider"><span class="visually-hidden">Ura</span><input type="range" data-slider="${body}" min="0" value="0" step="1"></label>
    <p class="agro-line" data-readout aria-live="polite"></p>`, 'sky-wide');
}

function drawPath(root, { loc, dateKey }, body, color, charts) {
  const path = dayPath(body, loc, dateKey, 10);
  const { today, at } = reference(dateKey);
  const slider = root.querySelector('[data-slider]');
  const readout = root.querySelector('[data-readout]');
  slider.max = String(path.length - 1);
  const start = path.findIndex((p) => p.time >= at);
  slider.value = String(today && start >= 0 ? start : Math.floor(path.length / 2));
  const marker = () => path.map((p, i) => (i === Number(slider.value) ? p.altitude : null));
  const describe = () => {
    const p = path[Number(slider.value)];
    readout.textContent = `${hm(p.time)} · višina ${deg(p.altitude)} · azimut ${deg(p.azimuth)} ${compass(p.azimuth)}${p.altitude < 0 ? ' · pod obzorjem' : ''}`;
  };
  describe();
  if (!window.Chart) return;
  const options = baseChartOptions();
  options.plugins.legend.display = false;
  options.plugins.tooltip.callbacks = {
    label: (c) => (c.datasetIndex === 0 ? `${deg(c.parsed.y)} · ${compass(path[c.dataIndex].azimuth)}` : null),
  };
  options.scales.y.ticks.callback = (v) => `${v}°`;
  options.scales.y.grid = { color: (c) => (c.tick.value === 0 ? CHART.text : CHART.grid) };
  const chart = new window.Chart(root.querySelector('[data-chart="path"]'), {
    type: 'line',
    data: {
      labels: path.map((p) => hm(p.time)),
      datasets: [
        { data: path.map((p) => p.altitude), borderColor: color, borderWidth: 2, pointRadius: 0, fill: { target: 'origin', above: `${color}33`, below: 'transparent' } },
        { data: marker(), borderColor: color, backgroundColor: '#fff', pointRadius: 6, showLine: false },
      ],
    },
    options,
  });
  charts.push(chart);
  slider.addEventListener('input', () => {
    describe();
    chart.data.datasets[1].data = marker();
    chart.update('none');
  });
}

function drawYear(root, { loc, dateKey }, charts) {
  const canvas = root.querySelector('[data-chart="year"]');
  if (!canvas || !window.Chart) return;
  const days = yearDayLengths(loc, Number(dateKey.slice(0, 4)));
  const options = baseChartOptions();
  options.plugins.legend.display = false;
  options.plugins.tooltip.callbacks = { label: (c) => duration(days[c.dataIndex].minutes) };
  options.scales.y.ticks.callback = (v) => `${v} h`;
  options.scales.x.ticks.maxTicksLimit = 12;
  charts.push(new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: days.map((d) => dayMonth(new Date(zonedMs(d.dateKey, 12)))),
      datasets: [{
        data: days.map((d) => (d.minutes == null ? null : d.minutes / 60)),
        borderColor: CHART.temp,
        borderWidth: 2,
        pointRadius: days.map((d) => (d.dateKey === dateKey ? 5 : 0)),
        pointBackgroundColor: '#fff',
      }],
    },
    options,
  }));
}

/* ————— Sonce ————— */

function sun({ loc, dateKey }) {
  const s = sunDay(loc, dateKey);
  const { today, at } = reference(dateKey);
  const t = s.twilight;
  const both = (a, b) => `${hm(a)} / ${hm(b)}`;
  return `<div class="agro-grid">
    ${card('☀️', '#f59e0b', 'Sončni dan', fullDate(at), table([
      ['Vzhod', hm(s.rise) + direction(s.riseAzimuth)],
      ['Poldan (najvišja lega)', hm(s.noon)],
      ['Največja višina', deg(s.noonAltitude)],
      ['Zahod', hm(s.set) + direction(s.setAzimuth)],
      ['Dolžina dneva', duration(s.dayMinutes)],
      ['Sprememba od dneva prej', change(s.dayChangeMinutes)],
      ['Dolžina noči (do naslednjega vzhoda)', duration(s.nightMinutes)],
      [today ? 'Višina zdaj' : 'Višina ob 12:00', nowCells(A.Body.Sun, loc, at)],
    ]))}
    ${card('🌆', '#818cf8', 'Somrak in svetloba', 'zjutraj / zvečer', `${table([
      ['Civilni somrak (−6°)', both(t.civil.dawn, t.civil.dusk)],
      ['Navtični somrak (−12°)', both(t.nautical.dawn, t.nautical.dusk)],
      ['Astronomski somrak (−18°)', both(t.astronomical.dawn, t.astronomical.dusk)],
      ['Zlata ura zjutraj', range(s.golden.morning)],
      ['Zlata ura zvečer', range(s.golden.evening)],
      ['Modra ura zjutraj', range(s.blue.morning)],
      ['Modra ura zvečer', range(s.blue.evening)],
    ])}<p class="agro-note">Ura pri somraku pomeni začetek (zjutraj) oziroma konec (zvečer). Zlata ura: Sonce med −4° in +6°; modra ura: med −6° in −4° (uveljavljen fotografski dogovor). »—« pomeni, da Sonce te višine ta dan ne doseže.</p>`)}
    ${pathCard(A.Body.Sun, 'Pot Sonca')}
    ${card('📅', '#fbbf24', `Dolžina dneva v letu ${dateKey.slice(0, 4)}`, 'bela pika je izbrani dan', '<div class="agro-chart"><canvas data-chart="year" role="img" aria-label="Dolžina dneva skozi leto"></canvas></div>', 'sky-wide')}
    ${card('🌍', '#4ade80', 'Solsticiji in enakonočja', 'naslednji po izbranem dnevu', table(upcomingSeasons(at).map((e) => [e.name, dateTime(e.time)])))}
    ${card('ℹ️', '#94a3b8', 'Zakaj se čas lahko razlikuje', '', '<p class="agro-note">Izračun velja za ravno obzorje in običajno lom svetlobe v ozračju (refrakcijo). Hribi, stavbe in drevesa vzhod zakasnijo in zahod pohitrijo, v dolinah tudi za več deset minut. Refrakcija se ob obzorju spreminja s temperaturo in tlakom, zato je dejanski čas lahko drugačen za minuto ali več. <strong>V Sonce nikoli ne glej brez ustreznega filtra.</strong></p>')}
  </div>`;
}

/* ————— Luna ————— */

function moon({ loc, dateKey }) {
  const m = moonDay(loc, dateKey);
  const { today, at } = reference(dateKey);
  const state = moonState(at);
  const apsides = nextApsides(at);
  return `<div class="agro-grid">
    ${card('🌙', '#a78bfa', state.name, today ? `zdaj, ob ${hm(at)}` : `${fullDate(at)} ob 12:00`, `
      <div class="sky-moonrow">${moonSvg(state.illumination, state.waxing, 120)}
        <p class="agro-big">${num(state.illumination * 100)} % <span class="agro-big__lbl">osvetljene ploskve</span></p>
      </div>
      ${table([
        ['Starost (od mlaja)', `${num(moonAge(at), 1)} dni`],
        ['Mena', state.waxing ? 'rastoča (osvetljenost narašča)' : 'pojemajoča (osvetljenost upada)'],
        ['Pot po nebu', state.ascending ? 'dvigajoča (deklinacija narašča)' : 'spuščajoča (deklinacija pada)'],
        ['Deklinacija', deg(state.declination)],
        ['Oddaljenost od Zemlje', km(state.distanceKm)],
        [today ? 'Višina zdaj' : 'Višina ob 12:00', nowCells(A.Body.Moon, loc, at)],
      ])}`)}
    ${card('🔭', '#38bdf8', 'Vzhod in zahod', fullDate(at), `${table([
      ['Vzhod', m.rise ? hm(m.rise) + direction(m.riseAzimuth) : 'ta dan ne vzide'],
      ['Najvišja lega', m.transit ? `${hm(m.transit)} · ${deg(m.transitAltitude)}` : 'ta dan je ni'],
      ['Zahod', m.set ? hm(m.set) + direction(m.setAzimuth) : 'ta dan ne zaide'],
    ])}<p class="agro-note">Luna vzide vsak dan v povprečju približno 50 minut pozneje, zato je približno enkrat na mesec dan brez vzhoda in dan brez zahoda.</p>`)}
    ${card('🌗', '#fbbf24', 'Naslednje štiri mene', '', table(nextQuarters(at).map((q) => [`${q.emoji} ${q.name}`, dateTime(q.time)])))}
    ${card('🛰️', '#4ade80', 'Perigej in apogej', 'Zemlji najbližja in najbolj oddaljena točka', table(
      [['Perigej', apsides.perigee], ['Apogej', apsides.apogee]]
        .sort((a, b) => a[1].time - b[1].time)
        .map(([name, e]) => [name, `${dateTime(e.time)}<br>${km(e.distanceKm)}`]),
    ))}
    ${pathCard(A.Body.Moon, 'Pot Lune')}
  </div>`;
}

const TABS = { pregled: overview, sonce: sun, luna: moon };
export const TAB_IDS = Object.keys(TABS);

let charts = [];

export function renderSky(root, state) {
  charts.forEach((c) => c.destroy());
  charts = [];
  const place = `<p class="agro-status">📍 ${esc(state.loc.name)} (${num(state.loc.lat, 3)}°, ${num(state.loc.lon, 3)}°) · časi so v slovenskem času (Europe/Ljubljana)</p>`;
  root.innerHTML = place + TABS[state.tab](state);
  if (state.tab === 'sonce') {
    drawPath(root, state, A.Body.Sun, CHART.temp, charts);
    drawYear(root, state, charts);
  } else if (state.tab === 'luna') {
    drawPath(root, state, A.Body.Moon, CHART.purple, charts);
  }
}
