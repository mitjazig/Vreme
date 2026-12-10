/**
 * Pregled noči glede pozebe – čiste funkcije.
 * Pragi in ocena temperature pri tleh so isti kot v detektorju opozoril (alerts-config.js: T.frost*),
 * opozorila sama ostanejo sezonska. Tip ohlajanja je poenostavljena razlaga iz modelskih podatkov, ne diagnoza.
 * Pragov po kulturah ni (brez citiranega vira). Manjkajoči podatki = »ni ocene«, ne »ni pozebe«.
 */
import { T } from './alerts-config.js';
import { localDateKey, localHour, zonedMs } from './alerts-engine.js';
import { addDays } from './agro-water.js';

export const NIGHT = { fromHour: 18, toHour: 9, count: 3, minCoverage: 0.8 };

const ok = (v) => v != null && Number.isFinite(v);
const median = (a) => {
  const s = a.filter(ok).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function isClearCalm(cloud, wind) {
  return ok(cloud) && ok(wind) && cloud <= T.frostClearCloudPct && wind <= T.frostCalmWindKmh;
}
/** Ocena temperature pri tleh; null, če manjka kateri vhod. */
export function groundEstimate(temp, cloud, wind) {
  if (!ok(temp) || !ok(cloud) || !ok(wind)) return null;
  return temp - (isClearCalm(cloud, wind) ? T.frostClearCalmOffsetC : T.frostOtherOffsetC);
}
/** 'radiative' | 'advective' | 'unclear' */
export function coolingType(temp, cloud, wind) {
  if (!ok(temp) || !ok(cloud) || !ok(wind)) return 'unclear';
  if (isClearCalm(cloud, wind)) return 'radiative';
  if (wind > T.frostCalmWindKmh && temp <= 0) return 'advective';
  return 'unclear';
}

/** Datumi (večerov) naslednjih noči; pred 9. uro je prva noč tista, ki še traja. */
export function nightKeys(now, count = NIGHT.count) {
  const today = localDateKey(now);
  const first = localHour(now) < NIGHT.toHour ? addDays(today, -1) : today;
  return Array.from({ length: count }, (_, i) => addDays(first, i));
}

function modelNight(times, s, idx, expected) {
  const have = idx.filter((i) => ok(s.temp?.[i]));
  if (have.length < expected * NIGHT.minCoverage) return null;
  let at = have[0];
  for (const i of have) if (s.temp[i] < s.temp[at]) at = i;
  const grounds = have.map((i) => groundEstimate(s.temp[i], s.cloud?.[i], s.wind?.[i])).filter(ok);
  const v = (k) => (ok(s[k]?.[at]) ? s[k][at] : null);
  return {
    tmin: s.temp[at], at: times[at],
    ground: grounds.length >= have.length * NIGHT.minCoverage ? Math.min(...grounds) : null,
    hoursBelow0: have.filter((i) => s.temp[i] < 0).length,
    dew: v('dew'), cloud: v('cloud'), wind: v('wind'),
  };
}

/**
 * @param {{times:number[], models:Object}} fc  urni podatki po modelih (kot za opozorila)
 * @returns {Array<{key:string, from:number, to:number, status:'ok'|'nodata', ...}>}
 */
export function frostNights(fc, now) {
  return nightKeys(now).map((key) => {
    const from = zonedMs(key, NIGHT.fromHour);
    const to = zonedMs(addDays(key, 1), NIGHT.toHour);
    const idx = [];
    for (let i = 0; i < (fc?.times?.length ?? 0); i++) if (fc.times[i] >= from && fc.times[i] <= to) idx.push(i);
    const expected = Math.round((to - from) / 3600_000) + 1;
    const per = Object.entries(fc?.models ?? {}).map(([name, s]) => {
      const r = modelNight(fc.times, s, idx, expected);
      return r && { name, ...r };
    }).filter(Boolean);
    if (!per.length) return { key, from, to, status: 'nodata' };
    const tmins = per.map((m) => m.tmin);
    const med = median(tmins);
    // Čas, rosišče, oblačnost in veter vzamemo iz modela, ki je najbližje mediani minimuma.
    const rep = per.reduce((a, b) => (Math.abs(b.tmin - med) < Math.abs(a.tmin - med) ? b : a));
    const grounds = per.map((m) => m.ground).filter(ok);
    return {
      key, from, to, status: 'ok',
      tmin: med, tminLo: Math.min(...tmins), tminHi: Math.max(...tmins),
      ground: median(grounds),
      hoursBelow0: Math.round(median(per.map((m) => m.hoursBelow0))),
      at: rep.at, dew: rep.dew, cloud: rep.cloud, wind: rep.wind,
      type: coolingType(rep.tmin, rep.cloud, rep.wind),
      models: per.length,
      below0: per.filter((m) => m.tmin < 0).length,
      groundBelow0: per.filter((m) => ok(m.ground) && m.ground < 0).length,
      groundModels: grounds.length,
    };
  });
}

/** Ali so sezonska opozorila o pozebi v mesecu dneva `key` aktivna. */
export const frostAlertSeason = (key) => T.frostMonths.includes(Number(key.slice(5, 7)) - 1);
