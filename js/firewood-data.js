/** Vhodi za indeks drv: napoved (združeni modeli), lokalna opozorila in FWI. Samo v pomnilniku. */
import { fetchFirewoodForecast } from './forecast.js';
import { cached, loadAlerts, getFireDanger } from './alerts-data.js';
import { localDateKey } from './alerts-engine.js';

export async function loadFirewoodInput({ force = false } = {}) {
  const [fc, alerts, fire] = await Promise.allSettled([
    cached('firewood', fetchFirewoodForecast, force),
    loadAlerts({ force }),
    getFireDanger(force),
  ]);
  if (fc.status === 'rejected') throw new Error(fc.reason?.message ?? 'napoved ni na voljo');
  return {
    now: Date.now(),
    times: fc.value.times,
    hourly: fc.value.hourly,
    fetchedAt: fc.value.fetchedAt,
    alerts: alerts.status === 'fulfilled' ? alerts.value : null,
    fwi: fire.status === 'fulfilled' ? fire.value.map((d) => ({ dateKey: localDateKey(d.date.getTime()), fwi: d.fwi })) : null,
    notes: {
      alerts: alerts.status === 'rejected',
      fire: fire.status === 'rejected',
    },
  };
}
