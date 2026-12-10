/** Stran Klimatološki observatorij. */
import { initPwaUpdates } from './pwa-update.js';
import { initContrast } from './contrast.js';
import { initKlima } from './klima-ui.js';
import './site-nav.js';

initPwaUpdates?.();
initContrast?.();
initKlima();
