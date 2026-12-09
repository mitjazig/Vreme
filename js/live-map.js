/**
 * Interaktivni zemljevid »Vreme v živo« (Leaflet, nalagan šele ob potrebi).
 * Plasti: postaja IKOPER43, krogi 5/10/25/50/100 km, padavinski radar (RainViewer, zadnja sličica),
 * satelitsko zaznani utripi strel (EUMETSAT MTG-LI). Surovih zaznav posameznih strel NI:
 * zato brez števila, razdalje in smeri strel. Klik na zemljevid pokaže razdaljo/smer točke od postaje.
 */
import { STATION, RINGS_KM, describePoint, formatKm, wmsSlot, isoNoMs } from './live-geo.js';
import { cached } from './alerts-data.js';

const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const EUMETSAT_WMS = 'https://view.eumetsat.int/geoserver/wms';
const RADAR_MANIFEST = 'https://api.rainviewer.com/public/weather-maps.json';
const HOME_VIEW = { center: [STATION.lat, STATION.lon], zoom: 8 };
const LI_STEP_MIN = 5;
const LI_REFRESH_MS = 5 * 60_000;
const RADAR_REFRESH_MS = 10 * 60_000;
const TZ = 'Europe/Ljubljana';
const clock = (ms) => new Date(ms).toLocaleTimeString('sl-SI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

let leafletPromise = null;
export function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  leafletPromise ??= new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = LEAFLET_CSS; document.head.appendChild(l);
    }
    const s = document.createElement('script');
    s.src = LEAFLET_JS; s.onload = () => resolve(window.L); s.onerror = () => { leafletPromise = null; reject(new Error('Zemljevida ni mogoče naložiti')); };
    document.head.appendChild(s);
  });
  return leafletPromise;
}

/**
 * @param {HTMLElement} root  vsebnik z #live-map in kontrolami (glej live.html)
 * @param {{onStatus?:(s:object)=>void}} opts
 */
export async function createLiveMap(root, opts = {}) {
  const L = await loadLeaflet();
  const el = root.querySelector('#live-map');
  const map = L.map(el, { zoomControl: true, attributionControl: true, minZoom: 5, maxZoom: 12 }).setView(HOME_VIEW.center, HOME_VIEW.zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 12, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map);

  /* Postaja in krogi */
  L.circleMarker([STATION.lat, STATION.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#38bdf8', fillOpacity: 1 })
    .bindTooltip(STATION.name).addTo(map);
  const rings = L.layerGroup();
  for (const km of RINGS_KM) {
    L.circle([STATION.lat, STATION.lon], { radius: km * 1000, color: '#e2e8f0', weight: 1, opacity: 0.75, dashArray: '4 4', fill: false, interactive: false }).addTo(rings);
    const dLat = km / 111.195;
    L.marker([STATION.lat + dLat, STATION.lon], {
      interactive: false,
      icon: L.divIcon({ className: 'live-ring-label', html: `${km} km`, iconSize: [40, 14], iconAnchor: [20, 7] }),
    }).addTo(rings);
  }
  rings.addTo(map);

  /* Radar (RainViewer) – samo zadnja pretekla sličica; animacija v fazi 5C */
  const state = { radar: null, radarFrame: null, li: null, liSlot: null, timers: [] };
  async function loadRadar() {
    const data = await cached('rainviewer', async () => {
      const r = await fetch(RADAR_MANIFEST);
      if (!r.ok) throw new Error(`RainViewer HTTP ${r.status}`);
      return r.json();
    }, true);
    const past = data.radar?.past ?? [];
    if (!past.length) throw new Error('Ni radarskih sličic');
    const f = past[past.length - 1];
    const layer = L.tileLayer(`${data.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
      opacity: Number(root.querySelector('[data-op="radar"]')?.value ?? 70) / 100, maxNativeZoom: 7, maxZoom: 12, zIndex: 300,
      attribution: '<a href="https://www.rainviewer.com" target="_blank" rel="noopener">RainViewer</a>',
    });
    const wasOn = state.radar ? map.hasLayer(state.radar) : root.querySelector('[data-layer="radar"]')?.checked;
    if (state.radar) map.removeLayer(state.radar);
    state.radar = layer; state.radarFrame = f.time * 1000;
    if (wasOn) layer.addTo(map);
    opts.onStatus?.({ radar: { time: state.radarFrame, ok: true } });
  }

  /* Strele – EUMETSAT MTG-LI (satelit; zakasnitev ~10 min; ne seznam posameznih strel) */
  function liLayer(slot) {
    return L.tileLayer.wms(EUMETSAT_WMS, {
      layers: 'mtg_fd:li_afa', format: 'image/png', transparent: true, version: '1.1.1', time: isoNoMs(slot),
      opacity: Number(root.querySelector('[data-op="li"]')?.value ?? 100) / 100, zIndex: 400,
      attribution: '© <a href="https://www.eumetsat.int" target="_blank" rel="noopener">EUMETSAT</a> MTG-LI',
    });
  }
  function refreshLi() {
    const slot = wmsSlot(Date.now(), LI_STEP_MIN, 10);
    if (slot === state.liSlot && state.li) return;
    const wasOn = state.li ? map.hasLayer(state.li) : root.querySelector('[data-layer="li"]')?.checked;
    if (state.li) map.removeLayer(state.li);
    state.li = liLayer(slot); state.liSlot = slot;
    if (wasOn) state.li.addTo(map);
    opts.onStatus?.({ li: { slot, ok: true } });
  }

  /* Kontrole plasti in prosojnost */
  const setLayer = (name, on) => {
    const lay = { radar: state.radar, li: state.li, rings }[name];
    if (!lay) return;
    if (on) lay.addTo(map); else map.removeLayer(lay);
  };
  root.querySelectorAll('[data-layer]').forEach((cb) => cb.addEventListener('change', () => setLayer(cb.dataset.layer, cb.checked)));
  root.querySelectorAll('[data-op]').forEach((sl) => sl.addEventListener('input', () => {
    const lay = { radar: state.radar, li: state.li }[sl.dataset.op];
    lay?.setOpacity(Number(sl.value) / 100);
  }));

  /* Klik: razdalja in smer od postaje (haversine) */
  map.on('click', (e) => {
    const d = describePoint(e.latlng.lat, e.latlng.lng);
    L.popup().setLatLng(e.latlng).setContent(`${formatKm(d.km)} od postaje, smer ${d.dir} (${Math.round(d.bearing)}°)`).openOn(map);
  });

  /* Domov in celozaslonski način */
  root.querySelector('[data-action="home"]')?.addEventListener('click', () => map.setView(HOME_VIEW.center, HOME_VIEW.zoom));
  const wrap = root.querySelector('.live-map-wrap');
  const fsBtn = root.querySelector('[data-action="fullscreen"]');
  const isFull = () => document.fullscreenElement === wrap || wrap.classList.contains('live-map-wrap--full');
  const refit = () => setTimeout(() => map.invalidateSize(), 150);
  fsBtn?.addEventListener('click', async () => {
    if (isFull()) {
      if (document.fullscreenElement) await document.exitFullscreen();
      wrap.classList.remove('live-map-wrap--full');
    } else if (wrap.requestFullscreen) {
      try { await wrap.requestFullscreen(); } catch { wrap.classList.add('live-map-wrap--full'); }
    } else wrap.classList.add('live-map-wrap--full'); // iOS Safari brez Fullscreen API
    fsBtn.setAttribute('aria-pressed', String(isFull()));
    refit();
  });
  document.addEventListener('fullscreenchange', () => { fsBtn?.setAttribute('aria-pressed', String(isFull())); refit(); });

  /* Osveževanje po frekvenci vira; ustavljeno v skritem zavihku */
  const safe = async (fn, key) => { try { await fn(); } catch (e) { opts.onStatus?.({ [key]: { ok: false, error: e.message } }); } };
  await Promise.all([safe(loadRadar, 'radar'), safe(async () => refreshLi(), 'li')]);
  let lastRadar = Date.now(); let lastLi = Date.now();
  const tick = () => {
    if (document.hidden) return;
    const now = Date.now();
    if (now - lastLi >= LI_REFRESH_MS) { lastLi = now; safe(async () => refreshLi(), 'li'); }
    if (now - lastRadar >= RADAR_REFRESH_MS) { lastRadar = now; safe(loadRadar, 'radar'); }
  };
  state.timers.push(setInterval(tick, 60_000));
  document.addEventListener('visibilitychange', tick);

  return { map, state, setLayer, refit, destroy() { state.timers.forEach(clearInterval); map.remove(); }, clock };
}
