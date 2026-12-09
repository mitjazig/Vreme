/**
 * Podatki za lokalna opozorila: en klic napovedi (3 modeli) + morje + FWI.
 * Rezultati so samo v pomnilniku (brez trajnega shranjevanja); isti zahtevek se ne ponavlja
 * (skupen Promise) in se osveži največ vsakih CACHE_MIN minut.
 */
import { fetchAlertForecast, fetchAlertMarine, fetchFireDanger, calcTides } from './forecast.js';
import { SEA_POINT, CACHE_MIN } from './alerts-config.js';
import { evaluateAlerts, localDateKey } from './alerts-engine.js';

const memo = new Map(); // ključ → { at, promise }

export function cached(key, fn, force = false) {
  const hit = memo.get(key);
  if (hit && !force && Date.now() - hit.at < CACHE_MIN * 60_000) return hit.promise;
  const promise = fn();
  memo.set(key, { at: Date.now(), promise });
  promise.catch(() => memo.delete(key));
  return promise;
}

/** FWI z skupnim predpomnilnikom (uporabljata ga tudi stran Napoved in opozorila). */
export function getFireDanger(force = false) {
  return cached('fire', fetchFireDanger, force);
}

function astroFor(times) {
  if (!times?.length) return null;
  const { points } = calcTides(times[0], times.length);
  const byHour = new Map(points.map((p) => [p.time.getTime(), p.level]));
  return { times, level: times.map((t) => byHour.get(t) ?? null) };
}

/**
 * Naloži vse vhode in izračuna opozorila. Vsak vir lahko odpove neodvisno:
 * manjkajoč vir → nevarnosti brez podatkov so označene »ni podatkov«.
 */
export async function loadAlerts({ force = false } = {}) {
  const [fc, marine, fire] = await Promise.allSettled([
    cached('forecast', fetchAlertForecast, force),
    cached('marine', () => fetchAlertMarine(SEA_POINT.lat, SEA_POINT.lon), force),
    getFireDanger(force),
  ]);
  const errors = {};
  if (fc.status === 'rejected') errors.forecast = fc.reason?.message ?? 'napaka';
  if (marine.status === 'rejected') errors.marine = marine.reason?.message ?? 'napaka';
  if (fire.status === 'rejected') errors.fire = fire.reason?.message ?? 'napaka';

  const f = fc.status === 'fulfilled' ? fc.value : null;
  const m = marine.status === 'fulfilled' ? marine.value : null;
  const input = {
    now: Date.now(),
    fetchedAt: f?.fetchedAt ?? null,
    times: f?.times ?? [],
    models: f?.models ?? {},
    marine: m,
    tideAstro: m ? astroFor(m.times) : null,
    fwi: fire.status === 'fulfilled'
      ? fire.value.map((d) => ({ dateKey: localDateKey(d.date.getTime()), fwi: d.fwi }))
      : null,
    errors,
  };
  return evaluateAlerts(input);
}
