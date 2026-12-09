/** Stran Agrometeorologija: nalaganje podatkov in osveževanje. */
import { initPwaUpdates } from './pwa-update.js';
import { initContrast } from './contrast.js';
import { initAgro } from './agro-ui.js';
import './site-nav.js';

initPwaUpdates?.();
initContrast?.();
initAgro();
document.getElementById('btn-reload')?.addEventListener('click', () => initAgro({ force: true }));
