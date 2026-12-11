/**
 * Prikaz lokalnih opozoril: kompaktna vrstica/kartica na domači strani in podroben prikaz
 * (časovnica 72 h + razširljivi dogodki) na strani Napoved.
 * Lastna opozorila so vedno označena kot informativna in ločena od uradnih ARSO.
 */
import { LEVELS, HAZARDS, T, WINDOW_H } from './alerts-config.js';
import { whenText, formatPeakValue, localHour, localDateKey, zonedMs } from './alerts-engine.js';
import { addDays } from './agro-water.js';

const TZ = 'Europe/Ljubljana';
export const OFFICIAL_ARSO_URL = 'https://meteo.arso.gov.si/met/sl/warning/';
export const OFFICIAL_METEOALARM_URL = 'https://meteoalarm.org/en/live/country/SI';

const clock = (ms) => new Date(ms).toLocaleTimeString('sl-SI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dateTime = (ms) => new Date(ms).toLocaleString('sl-SI', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lvl = (n) => LEVELS[n]?.label ?? '';

function officialLine() {
  return `<a class="inline-link" href="${OFFICIAL_ARSO_URL}" target="_blank" rel="noopener">Uradna opozorila ARSO</a>`;
}

function missingText(result) {
  const names = result.noData.map((id) => HAZARDS[id]?.title ?? id).filter(Boolean);
  const dis = Object.values(result.hazards).filter((h) => h.status === 'disabled');
  const parts = [];
  if (names.length) parts.push(`brez ocene (ni podatkov): ${names.join(', ').toLowerCase()}`);
  if (dis.length) parts.push(dis.map((h) => `${h.title.toLowerCase()} ni upoštevana`).join('; '));
  return parts.join(' · ');
}

function eventRowInner(ev, now) {
  return `
    <span class="alert-row__icon" aria-hidden="true">${ev.icon}</span>
    <span class="alert-row__body">
      <span class="alert-row__title">${esc(ev.title)}<em class="alert-badge alert-badge--l${ev.level}">${lvl(ev.level)}</em></span>
      <span class="alert-row__when">${esc(whenText(ev, now))}${ev.daily ? '' : ` · vrh okoli ${localHourLabel(ev.peakTime)}, ${esc(formatPeakValue(ev))}`}</span>
    </span>`;
}
const localHourLabel = (ms) => `${localHour(ms)}.`;

/** Domača stran: največ 3 pomembni dogodki; sicer diskretna vrstica. */
export function renderHomeAlerts(result, error) {
  const el = document.getElementById('alerts-home');
  if (!el) return;
  el.hidden = false;
  if (!result?.anyData) {
    el.innerHTML = `<p class="alerts-quiet alerts-quiet--warn">Lokalnih opozoril trenutno ni mogoče izračunati${error ? ` (${esc(error)})` : ''}. ${officialLine()}.</p>`;
    return;
  }
  const stale = result.stale
    ? `<span class="src-tag src-tag--off">zastarelo</span> napoved ni bila osvežena od ${clock(result.fetchedAt)} · ` : '';
  const shown = result.events.filter((e) => e.hazard !== 'disagree' && e.hazard !== 'pressure').slice(0, 3);
  if (!shown.length) {
    const miss = missingText(result);
    el.innerHTML = `<p class="alerts-quiet">${stale}Lokalna opozorila: ni zaznanih posebnosti v naslednjih ${WINDOW_H} urah · napoved ${clock(result.fetchedAt)}${miss ? ` · ${esc(miss)}` : ''} · ${officialLine()} · <a class="inline-link" href="./forecast.html#sec-alerts">podrobnosti</a></p>`;
    return;
  }
  el.innerHTML = `
    <section class="card alerts-card" aria-label="Lokalna vremenska opozorila">
      <div class="card__head">
        <span class="card__icon" style="--tone:#fbbf24" aria-hidden="true">⚠️</span>
        <div>
          <h3 class="card__title">Lokalna opozorila</h3>
          <p class="card__desc">Lastni izračun IKOPER43 · informativno · <strong>ni uradno opozorilo ARSO</strong></p>
        </div>
      </div>
      <ul class="alert-list">
        ${shown.map((ev) => `<li class="alert-row alert-row--l${ev.level}">${eventRowInner(ev, result.now)}</li>`).join('')}
      </ul>
      <p class="alerts-foot">${stale}Napoved ${clock(result.fetchedAt)} · ${officialLine()} · <a class="inline-link" href="./forecast.html#sec-alerts">vsa opozorila in časovnica</a> · <a class="inline-link" href="./live.html">Vreme v živo</a></p>
    </section>`;
}

/* ————— Podrobno ————— */
function thresholdText(id) {
  const f = (a, u) => a.map((v) => `${Math.round(v * 10) / 10}`).join(' / ') + ` ${u}`;
  switch (id) {
    case 'bora': case 'jugo': return `Pragovi sunkov: ${f(T.gustKmh, 'km/h')}`;
    case 'thunder': return `CAPE ${f(T.capeJkg, 'J/kg')}, LI ≤ ${T.liMax}, CIN ≥ ${T.cinStrongJkg} J/kg zniža stopnjo`;
    case 'rainIntense': return `${f(T.rainRateMmH, 'mm/h')}; v 6 h ${f(T.rain6hMm, 'mm')}`;
    case 'rainProlonged': return `24 h: ${f(T.rain24hMm, 'mm')}; 72 h: ${f(T.rain72hMm, 'mm')}`;
    case 'frost': return `ocena tal ≤ ${T.frostGroundC.join(' / ')} °C`;
    case 'ice': return `padavine pri ${T.iceTempRangeC[0]} … ${T.iceTempRangeC[1]} °C; zmrznjen dež = visoka`;
    case 'heat': return `T ≥ ${f(T.heatC, '°C')}`;
    case 'heatLoad': return `občutena ≥ ${f(T.heatLoadFeelC, '°C')}; tropska noč ≥ ${T.tropicalNightC} °C`;
    case 'cold': return `občutena ≤ ${f(T.coldFeelC, '°C')}`;
    case 'fog': return `vidljivost ≤ ${f(T.visibilityM, 'm')}`;
    case 'fire': return `FWI ≥ ${f(T.fwi, '')}`;
    case 'tide': return `gladina ≥ ${f(T.seaLevelM, 'm')} nad srednjo`;
    case 'waves': return `val ≥ ${f(T.waveM, 'm')}`;
    case 'pressure': return `padec ${f(T.pressureFall3hHpa, 'hPa/3 h')}; porast ≥ ${T.pressureRise3hHpa} hPa/3 h`;
    default: return '';
  }
}

function sourceText(id) {
  if (id === 'fire') return 'Open-Meteo (urni vhodi) → FWI, dnevni indeks';
  if (id === 'tide' || id === 'waves') return 'Open-Meteo Marine (model)';
  return 'Open-Meteo: ECMWF IFS, DWD ICON, NOAA GFS (urna napoved)';
}

const dayName = new Intl.DateTimeFormat('sl-SI', { timeZone: TZ, weekday: 'long' });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** »danes 19.00«, »jutri 10.00«, sicer »sobota 10.00« */
function relTime(ms, now) {
  const diff = Math.round((zonedMs(localDateKey(ms)) - zonedMs(localDateKey(now))) / 86_400_000);
  const day = diff === 0 ? 'danes' : diff === 1 ? 'jutri' : dayName.format(ms);
  return `${day} ${clock(ms)}`;
}

/** Kaj pomeni vrednost v vrhu dogodka. */
const METRIC = {
  fog: 'Najmanjša vidljivost', bora: 'Najmočnejši sunki', jugo: 'Najmočnejši sunki', thunder: 'Največja energija ozračja (CAPE)',
  rainIntense: 'Največja jakost padavin', rainProlonged: 'Največja vsota padavin', frost: 'Najnižja ocena pri tleh', ice: 'Temperatura ob padavinah',
  heat: 'Najvišja temperatura', heatLoad: 'Najvišja občutena temperatura', cold: 'Najnižja občutena temperatura', fire: 'Indeks požarne ogroženosti',
  tide: 'Najvišja gladina morja', waves: 'Najvišji valovi', pressure: 'Sprememba tlaka',
};

function eventDetails(ev) {
  const h = HAZARDS[ev.hazard];
  const a = ev.agreement;
  return `
    <details class="wx-more">
      <summary>Podrobnosti</summary>
      <dl class="alert-detail__grid">
        <dt>Razlog</dt><dd>${esc(ev.note)}</dd>
        <dt>Začetek</dt><dd>${dateTime(ev.start)}</dd>
        <dt>Konec</dt><dd>${dateTime(ev.end)}</dd>
        ${ev.daily ? '' : `<dt>Vrh</dt><dd>${dateTime(ev.peakTime)} · ${esc(formatPeakValue(ev))}</dd>`}
        <dt>Ujemanje modelov</dt><dd>${a.agree} od ${a.total} (${esc(a.models.join(', '))}) · negotovost ${ev.uncertainty.label} – ${esc(ev.uncertainty.note)}. <span class="muted">Ni statistično kalibrirana verjetnost.</span></dd>
        <dt>Veljavnost</dt><dd>${esc(h.geo)}</dd>
        <dt>Izračun</dt><dd>${esc(h.how)} ${esc(thresholdText(ev.hazard))}.</dd>
        <dt>Vir</dt><dd>${esc(sourceText(ev.hazard))}</dd>
      </dl>
    </details>`;
}

function eventCard(ev, now) {
  const h = HAZARDS[ev.hazard];
  const advice = h.advice[Math.min(ev.level, h.advice.length) - 1] ?? h.advice[h.advice.length - 1];
  const duration = ev.daily
    ? esc(cap(whenText(ev, now)))
    : ev.start <= now ? `Do ${esc(relTime(ev.end, now).replace(/^danes /, ''))}` : `${esc(cap(relTime(ev.start, now)))} – ${esc(relTime(ev.end, now))}`;
  const peak = formatPeakValue(ev);
  return `
    <article class="wx-event alert-detail--l${ev.level}">
      <header class="wx-event__head">
        <span class="wx-event__icon" aria-hidden="true">${ev.icon}</span>
        <div><h4 class="wx-event__title">${esc(ev.title)}</h4><p class="wx-event__level">${lvl(ev.level)}</p></div>
      </header>
      <div class="wx-event__facts">
        ${peak ? `<div><span class="wx-lbl">${METRIC[ev.hazard] ?? 'Vrh'}</span><strong class="wx-big">${esc(peak)}</strong></div>` : ''}
        <div><span class="wx-lbl">Trajanje</span><strong>${duration}</strong>${ev.daily ? '' : `<span class="wx-peak">Vrh okoli ${clock(ev.peakTime)}</span>`}</div>
      </div>
      <p class="wx-event__advice">${esc(advice)}</p>
      ${eventDetails(ev)}
    </article>`;
}

function uncertaintyBox(ev, now) {
  return `
    <div class="wx-unc">
      <h4 class="wx-unc__title"><span aria-hidden="true">${ev.icon}</span> Negotovost napovedi</h4>
      <p class="wx-unc__what">${esc(ev.title)}</p>
      <p class="wx-unc__when">${esc(cap(relTime(ev.start, now)))} – ${esc(relTime(ev.end, now))}</p>
      ${eventDetails(ev)}
    </div>`;
}

function timeline(result) {
  const t0 = result.now;
  const end = t0 + WINDOW_H * 3600_000;
  const rows = {};
  for (const ev of result.events) {
    if (ev.hazard === 'disagree') continue;
    (rows[ev.hazard] ??= []).push(ev);
  }
  const ids = Object.keys(rows).sort((a, b) => Math.max(...rows[b].map((e) => e.level)) - Math.max(...rows[a].map((e) => e.level)));
  if (!ids.length) return '';
  const pos = (ms) => Math.min(100, Math.max(0, ((ms - t0) / (end - t0)) * 100));
  // začetki lokalnih dni znotraj okna
  const marks = [t0];
  for (let k = addDays(localDateKey(t0), 1); zonedMs(k) < end; k = addDays(k, 1)) marks.push(zonedMs(k));
  // prekratek zadnji ali prvi odsek nima prostora za ime dneva
  const labels = marks.map((m, i) => {
    const room = pos(marks[i + 1] ?? end) - pos(m);
    const name = cap(dayName.format(m));
    return room < 9 ? '' : `<span style="left:${pos(m)}%">${room < 22 ? `${name.slice(0, 3)}.` : name}</span>`;
  }).join('');
  const grid = marks.slice(1).map((m) => `<i class="wx-tl__line" style="left:${pos(m)}%"></i>`).join('');
  return `
    <h3 class="wx-h">Časovnica nevarnosti</h3>
    <div class="wx-tl" role="img" aria-label="Časovnica opozoril za naslednjih ${WINDOW_H} ur">
      <div class="wx-tl__days">${labels}</div>
      ${ids.map((id) => {
    const first = rows[id][0];
    return `
        <div class="wx-tl__row">
          <div class="wx-tl__track">${grid}
            ${rows[id].map((e) => `<span class="wx-tl__seg alert-detail--l${e.level}" style="left:${pos(e.start)}%;width:${Math.max(2.5, pos(e.end) - pos(e.start))}%" title="${esc(e.title)}: ${esc(whenText(e, t0))}"></span>`).join('')}
          </div>
          <p class="wx-tl__lbl"><strong>${esc(HAZARDS[id].title)}</strong> <span>${first.start <= t0 ? `zdaj do ${esc(relTime(first.end, t0))}` : `od ${esc(relTime(first.start, t0))}`}</span></p>
        </div>`;
  }).join('')}
    </div>`;
}

export function renderDetailAlerts(result, error) {
  const el = document.getElementById('alerts-detail');
  if (!el) return;
  const updated = result?.anyData ? `<p class="wx-updated"><span>🕘 Posodobljeno ob ${clock(result.fetchedAt)}</span><span>Lastni izračun · ni uradno opozorilo</span></p>` : '';
  const official = `
    <div class="wx-official">
      <h3 class="wx-official__title">🛡️ Uradna opozorila ARSO</h3>
      <p>Imajo prednost pred lastnimi izračuni. Tukaj jih ni mogoče neposredno prikazati.</p>
      <p class="wx-official__links"><a href="${OFFICIAL_ARSO_URL}" target="_blank" rel="noopener">Preveri uradna opozorila ↗</a> <a href="${OFFICIAL_METEOALARM_URL}" target="_blank" rel="noopener">Meteoalarm ↗</a></p>
    </div>`;
  if (!result?.anyData) {
    el.innerHTML = `${official}<p class="verif-msg">Lokalnih opozoril ni mogoče izračunati${error ? ` (${esc(error)})` : ''}. To NE pomeni, da ni nevarnosti.</p>`;
    return;
  }
  const now = result.now;
  const events = result.events.filter((e) => e.hazard !== 'disagree');
  const disagree = result.events.filter((e) => e.hazard === 'disagree');
  const active = events.filter((e) => e.start <= now && e.end > now).length;
  const count = [active ? `aktivnih: ${active}` : '', events.length > active ? `pričakovanih: ${events.length - active}` : ''].filter(Boolean).join(' · ');
  const stale = result.stale
    ? `<p class="verif-msg">Podatki napovedi so zastareli (zadnja osvežitev ${clock(result.fetchedAt)}). Osvežite stran.</p>` : '';
  const miss = missingText(result);
  el.innerHTML = `
    ${updated}
    ${official}
    ${stale}
    <h3 class="wx-h">Vremenske posebnosti <span>${count}</span></h3>
    ${events.length ? `<div class="wx-events">${events.map((e) => eventCard(e, now)).join('')}</div>` : `<p class="alerts-quiet">Ni zaznanih posebnosti v naslednjih ${WINDOW_H} urah za nevarnosti, za katere imamo podatke.</p>`}
    ${timeline(result)}
    ${disagree.map((e) => uncertaintyBox(e, now)).join('')}
    ${miss ? `<p class="alerts-foot">Opomba: ${esc(miss)}. Manjkajoč podatek ne pomeni, da nevarnosti ni.</p>` : ''}
    <p class="alerts-foot">Pragovi so začetne vrednosti in niso uradni kriteriji ARSO/Meteoalarm. Ujemanje modelov ni verjetnost.</p>`;
}
