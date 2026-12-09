/** Podatki za kombinirano napoved: napoved modelov + meritve postaje (samo v pomnilniku, brez podvojenih zahtevkov). */
import { fetchCombinedTemperature } from './forecast.js';
import { fetchHourlyObservations } from './sheets.js';
import { cached } from './alerts-data.js';
import { COMBINED } from './combined-config.js';

const HOUR = 3600_000;

export async function loadCombinedInput({ force = false } = {}) {
  const fc = await cached('combined-temp', fetchCombinedTemperature, force);
  const now = Date.now();
  let obs = null;
  let obsError = null;
  try {
    obs = await cached('combined-obs', () => fetchHourlyObservations(now - (COMBINED.hoursBack + 2) * HOUR, now, (r) => r.temp), force);
  } catch (e) {
    obsError = e.message ?? 'meritve niso dostopne';
  }
  return { ...fc, obs, obsError, now };
}
