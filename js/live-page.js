/** Stran »Vreme v živo« (faza 5A): nevtalna aktivnost + zemljevid. Podatki se nalagajo šele ob prikazu sekcije. */
import { initPwaUpdates } from './pwa-update.js';
import { initContrast } from './contrast.js';
import { loadAlerts } from './alerts-data.js';
import { whenText, formatPeakValue } from './alerts-engine.js';
import { OFFICIAL_ARSO_URL } from './alerts-ui.js';
import { createLiveMap } from './live-map.js';
import './site-nav.js';

const TZ = 'Europe/Ljubljana';
const clock = (ms) => new Date(ms).toLocaleTimeString('sl-SI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STALE_RADAR_MIN = 30;
const ARSO_RADAR_URL = 'https://meteo.arso.gov.si/met/sl/weather/observ/radar/';

/* ——— Trenutna nevihtna aktivnost ——— */
function renderStorm(result, error) {
  const el = document.getElementById('storm-content');
  if (!el) return;
  const links = `<a class="inline-link" href="${OFFICIAL_ARSO_URL}" target="_blank" rel="noopener">Uradna opozorila ARSO</a>`;
  let model;
  if (!result?.anyData) {
    model = `<p class="verif-msg">Modelskega nevihtnega potenciala ni mogoče izračunati${error ? ` (${esc(error)})` : ''}. To ne pomeni, da je območje varno.</p>`;
  } else {
    const th = result.hazards?.thunder;
    const evs = result.events.filter((e) => e.hazard === 'thunder');
    if (th?.status === 'nodata') model = '<p class="live-row">Nevihtni potencial: <strong>ni podatkov</strong> (ni ocene, ne pomeni odsotnosti nevarnosti).</p>';
    else if (!evs.length) model = `<p class="live-row">Nevihtni potencial (model, 72 h): <strong>ni zaznanega</strong> · napoved ${result.fetchedAt ? clock(result.fetchedAt) : '–'}.</p>`;
    else model = `<ul class="alert-list">${evs.map((e) => `<li class="alert-row alert-row--l${e.level}"><span class="alert-row__icon" aria-hidden="true">${e.icon}</span><span class="alert-row__body"><span class="alert-row__title">${esc(e.title)}</span><span class="alert-row__when">${esc(whenText(e, result.now))} · vrh ${esc(formatPeakValue(e))} · ujemanje modelov ${e.agreement.agree}/${e.agreement.total}</span></span></li>`).join('')}</ul>`;
  }
  el.innerHTML = `
    <div class="live-cols">
      <div class="live-col"><h3 class="live-h">Modelski nevihtni potencial</h3>${model}
        <p class="live-hint">Lastni izračun iz napovedi (CAPE, nevihtne kode). Ni zaznava strel in ni uradno opozorilo.</p></div>
      <div class="live-col"><h3 class="live-h">Zaznane strele</h3>
        <p class="live-row"><strong>Podatkov o posameznih strelah ni.</strong> Za brezplačno rabo ni dovoljenega vira surovih zaznav, zato ne prikazujemo števila, razdalje ali smeri strel.</p>
        <p class="live-hint">Sloj »Strele (satelit)« na zemljevidu prikazuje utripe, ki jih zazna satelit MTG-LI z zakasnitvijo nekaj minut. Prazen zemljevid <u>ne pomeni</u>, da je varno.</p></div>
      <div class="live-col"><h3 class="live-h">Uradno in radar</h3>
        <p class="live-row">${links} imajo prednost pred vsemi lastnimi prikazi.</p>
        <p class="live-hint"><a class="inline-link" href="${ARSO_RADAR_URL}" target="_blank" rel="noopener">ARSO radar</a> · Padavine na radarju niso strele; nevihtna aktivnost ni isto kot toča.</p></div>
    </div>`;
}

/* ——— Status plasti ——— */
const status = { radar: null, li: null };
function renderStatus() {
  const el = document.getElementById('live-status');
  if (!el) return;
  const rows = [];
  const r = status.radar;
  if (!r) rows.push('Radar: nalagam…');
  else if (!r.ok) rows.push(`Radar: ni dostopen (${esc(r.error ?? 'napaka')}). <a class="inline-link" href="${ARSO_RADAR_URL}" target="_blank" rel="noopener">ARSO radar</a>`);
  else {
    const age = Math.round((Date.now() - r.time) / 60000);
    rows.push(`Radar (RainViewer): zadnja sličica ${clock(r.time)} (pred ${age} min)${age > STALE_RADAR_MIN ? ' – <strong>zastarelo</strong>' : ''}`);
  }
  const l = status.li;
  if (!l) rows.push('Strele (satelit): nalagam…');
  else if (!l.ok) rows.push(`Strele (satelit): ni dostopno (${esc(l.error ?? 'napaka')})`);
  else rows.push(`Strele (EUMETSAT MTG-LI): zahtevan čas ${clock(l.slot)} (najbližji razpoložljiv), korak 5 min`);
  el.innerHTML = rows.map((x) => `<span class="live-status__row">${x}</span>`).join('');
}

async function initMap() {
  const root = document.getElementById('live-root');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';
  const msg = document.getElementById('live-map-msg');
  try {
    const m = await createLiveMap(root, { onStatus: (s) => { Object.assign(status, s); renderStatus(); } });
    msg?.remove();
    window.__liveMap = m;
    renderStatus();
  } catch (e) {
    root.dataset.ready = '';
    if (msg) msg.innerHTML = `Zemljevida ni mogoče prikazati (${esc(e.message)}). Poglejte <a class="inline-link" href="${ARSO_RADAR_URL}" target="_blank" rel="noopener">ARSO radar</a>.`;
  }
}

function init() {
  initPwaUpdates?.();
  initContrast?.();
  loadAlerts().then((r) => renderStorm(r)).catch((e) => renderStorm(null, e.message));
  const target = document.getElementById('live-root');
  if ('IntersectionObserver' in window && target) {
    const io = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) { io.disconnect(); initMap(); } }, { rootMargin: '200px' });
    io.observe(target);
  } else initMap();
  document.getElementById('btn-reload')?.addEventListener('click', () => location.reload());
}
init();
