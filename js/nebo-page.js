/** Stran »Sonce, Luna in nebo«: stanje (kraj, datum, zavihek) in krmilniki. Vse se računa lokalno. */
import { initPwaUpdates } from './pwa-update.js';
import { initContrast } from './contrast.js';
import { localDateKey } from './sky-core.js';
import { renderSky, updateNow, TAB_IDS } from './sky-ui.js';
import { initialLocation, saveLocation, locationOptions, deviceLocation } from './sky-location.js';
import './site-nav.js';

initPwaUpdates?.();
initContrast?.();

const $ = (id) => document.getElementById(id);
const root = $('sky-root');
const tabFromHash = () => (TAB_IDS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'pregled');
const today = () => localDateKey(Date.now());
const state = { loc: initialLocation(), dateKey: today(), tab: tabFromHash() };

function render() {
  document.querySelectorAll('[data-sky-tab]').forEach((b) => {
    const on = b.dataset.skyTab === state.tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1; // roving tabindex: v zavihke se vstopi z enim Tab
  });
  root.setAttribute('aria-labelledby', `sky-tab-${state.tab}`);
  $('sky-date').value = state.dateKey;
  try {
    renderSky(root, state);
  } catch (err) {
    console.error(err);
    root.innerHTML = '<p class="agro-status agro-status--warn">Izračuna ni bilo mogoče prikazati. Poskusi z drugim datumom ali krajem.</p>';
  }
}

let options = [];
function fillPlaces() {
  const { list, selected } = locationOptions(state.loc);
  options = list;
  $('sky-place').replaceChildren(...list.map((p, i) => new Option(p.name, String(i), false, i === selected)));
}
function setPlace(loc) {
  state.loc = loc;
  saveLocation(loc);
  fillPlaces();
  render();
}

$('sky-place').addEventListener('change', (e) => setPlace(options[Number(e.target.value)]));
$('sky-gps').addEventListener('click', async () => {
  try {
    setPlace(await deviceLocation());
    $('sky-msg').textContent = '';
  } catch (err) {
    $('sky-msg').textContent = err.message;
  }
});
$('sky-date').addEventListener('change', (e) => {
  const v = e.target.value;
  state.dateKey = v >= '1900-01-01' && v <= '2100-12-31' ? v : today();
  render();
});
$('sky-today').addEventListener('click', () => { state.dateKey = today(); render(); });
document.querySelectorAll('[data-sky-tab]').forEach((b) => b.addEventListener('click', () => {
  state.tab = b.dataset.skyTab;
  history.replaceState(null, '', `${location.search}#${state.tab}`);
  render();
}));
$('sky-tab-pregled').parentElement.addEventListener('keydown', (e) => {
  const i = TAB_IDS.indexOf(state.tab);
  const to = { ArrowRight: (i + 1) % TAB_IDS.length, ArrowLeft: (i + TAB_IDS.length - 1) % TAB_IDS.length, Home: 0, End: TAB_IDS.length - 1 }[e.key];
  if (to == null) return;
  e.preventDefault();
  state.tab = TAB_IDS[to];
  history.replaceState(null, '', `${location.search}#${state.tab}`);
  render();
  $(`sky-tab-${state.tab}`).focus();
});
window.addEventListener('hashchange', () => { state.tab = tabFromHash(); render(); });

setInterval(() => { if (!document.hidden) updateNow(root, state); }, 60_000);

fillPlaces();
render();
