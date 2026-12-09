/**
 * Prikaz lokalnih opozoril: kompaktna vrstica/kartica na domači strani in podroben prikaz
 * (časovnica 72 h + razširljivi dogodki) na strani Napoved.
 * Lastna opozorila so vedno označena kot informativna in ločena od uradnih ARSO.
 */
import { LEVELS, HAZARDS, T, WINDOW_H } from './alerts-config.js';
import { whenText, formatPeakValue, localHour } from './alerts-engine.js';

const TZ = 'Europe/Ljubljana';
export const OFFICIAL_ARSO_URL = 'https://meteo.arso.gov.si/met/sl/warning/';
export const OFFICIAL_METEOALARM_URL = 'https://meteoalarm.org/en/live/country/SI';

const clock = (ms) => new Date(ms).toLocaleTimeString('sl-SI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dateTime = (ms) => new Date(ms).toLocaleString('sl-SI', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const tickFmt = new Intl.DateTimeFormat('sl-SI', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit' });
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

function detailEvent(ev, now) {
  const h = HAZARDS[ev.hazard];
  const a = ev.agreement;
  const advice = h.advice[Math.min(ev.level, h.advice.length) - 1] ?? h.advice[h.advice.length - 1];
  return `
    <details class="alert-detail alert-detail--l${ev.level}">
      <summary class="alert-row alert-row--l${ev.level}">${eventRowInner(ev, now)}</summary>
      <dl class="alert-detail__grid">
        <dt>Razlog</dt><dd>${esc(ev.note)}</dd>
        <dt>Začetek</dt><dd>${dateTime(ev.start)}</dd>
        <dt>Konec</dt><dd>${dateTime(ev.end)}</dd>
        ${ev.daily ? '' : `<dt>Vrh</dt><dd>${dateTime(ev.peakTime)} · ${esc(formatPeakValue(ev))}</dd>`}
        <dt>Ujemanje modelov</dt><dd>${a.agree} od ${a.total} (${esc(a.models.join(', '))}) · negotovost ${ev.uncertainty.label} – ${esc(ev.uncertainty.note)}. <span class="muted">Ni statistično kalibrirana verjetnost.</span></dd>
        <dt>Veljavnost</dt><dd>${esc(h.geo)}</dd>
        <dt>Nasvet</dt><dd>${esc(advice)}</dd>
        <dt>Izračun</dt><dd>${esc(h.how)} ${esc(thresholdText(ev.hazard))}.</dd>
        <dt>Vir</dt><dd>${esc(sourceText(ev.hazard))}</dd>
      </dl>
    </details>`;
}

function timeline(result) {
  const t0 = result.now;
  const span = WINDOW_H * 3600_000;
  const rows = {};
  for (const ev of result.events) {
    if (ev.hazard === 'disagree') continue;
    (rows[ev.hazard] ??= []).push(ev);
  }
  const ids = Object.keys(rows).sort((a, b) => Math.max(...rows[b].map((e) => e.level)) - Math.max(...rows[a].map((e) => e.level)));
  if (!ids.length) return '';
  const pos = (ms) => Math.min(100, Math.max(0, ((ms - t0) / span) * 100));
  const ticks = [0, 12, 24, 36, 48, 60, 72].map((h) => `<span class="atl__tick" style="left:${(h / 72) * 100}%">${tickFmt.format(new Date(t0 + h * 3600_000)).replace(',', '')}</span>`).join('');
  return `
    <div class="atl" role="img" aria-label="Časovnica opozoril za naslednjih 72 ur">
      <div class="atl__axis">${ticks}</div>
      ${ids.map((id) => `
        <div class="atl__row"><span class="atl__lbl">${HAZARDS[id].icon} ${esc(HAZARDS[id].title)}</span>
          <span class="atl__track"><span class="atl__now" style="left:0"></span>
          ${rows[id].map((e) => `<span class="atl__seg atl__seg--l${e.level}" style="left:${pos(e.start)}%;width:${Math.max(1.5, pos(e.end) - pos(e.start))}%" title="${esc(e.title)}: ${esc(whenText(e, result.now))}"></span>`).join('')}
          </span></div>`).join('')}
    </div>`;
}

export function renderDetailAlerts(result, error) {
  const el = document.getElementById('alerts-detail');
  if (!el) return;
  const official = `
    <div class="alerts-official">
      <strong>Uradna opozorila ARSO</strong> imajo prednost pred spodnjimi lastnimi izračuni.
      V aplikaciji jih ni mogoče prikazati (vir ne dovoljuje branja iz brskalnika), zato jih poglejte na uradni strani:
      ${officialLine()} · <a class="inline-link" href="${OFFICIAL_METEOALARM_URL}" target="_blank" rel="noopener">Meteoalarm Slovenija</a>.
    </div>`;
  if (!result?.anyData) {
    el.innerHTML = `${official}<p class="verif-msg">Lokalnih opozoril ni mogoče izračunati${error ? ` (${esc(error)})` : ''}. To NE pomeni, da ni nevarnosti.</p>`;
    return;
  }
  const events = result.events;
  const stale = result.stale
    ? `<p class="verif-msg">Podatki napovedi so zastareli (zadnja osvežitev ${clock(result.fetchedAt)}). Osvežite stran.</p>` : '';
  const miss = missingText(result);
  const disagree = events.filter((e) => e.hazard === 'disagree');
  el.innerHTML = `
    ${official}
    ${stale}
    <div class="alerts-own-head"><span class="src-tag src-tag--calc">lastno informativno opozorilo IKOPER43</span>
      napoved ${clock(result.fetchedAt)} · izračun ${clock(result.now)} · točka Rakitovec (547 m)</div>
    ${events.length ? timeline(result) : `<p class="alerts-quiet">Ni zaznanih posebnosti v naslednjih ${WINDOW_H} urah za nevarnosti, za katere imamo podatke.</p>`}
    <div class="alert-details">${events.filter((e) => e.hazard !== 'disagree').map((e) => detailEvent(e, result.now)).join('')}${disagree.map((e) => detailEvent(e, result.now)).join('')}</div>
    ${miss ? `<p class="alerts-foot">Opomba: ${esc(miss)}. Manjkajoč podatek ne pomeni, da nevarnosti ni.</p>` : ''}
    <p class="alerts-foot">Pragovi so začetne vrednosti in niso uradni kriteriji ARSO/Meteoalarm. Ujemanje modelov ni verjetnost. Metodologija: <code>docs/OPOZORILA.md</code>.</p>`;
}
