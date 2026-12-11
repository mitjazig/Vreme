/** Stran Verifikacija modelov. */
import { initPwaUpdates } from './pwa-update.js';
import { initContrast } from './contrast.js';
import { initVerifPage } from './verif-ui.js';
import './site-nav.js';

initPwaUpdates?.();
initContrast?.();
initVerifPage();
