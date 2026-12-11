/**
 * Oljkarstvo (9C-1) – čiste funkcije. Prikaz pove, kakšno je VREME; ne ugotavlja poškodb, bolezni ali
 * prisotnosti škodljivcev in ne daje nasvetov za varstvo rastlin.
 */
import { localDateKey, localHour } from './alerts-engine.js';
import { addDays } from './agro-water.js';

const ok = (v) => v != null && Number.isFinite(v);

/** Orientacijske meje poškodb iz starejših slovenskih virov (odvisne od sorte, vlage, starosti in kondicije). */
export const OLIVE_FROST = [
  { id: 'active', label: 'Med rastjo', limit: -2, text: '−2 do −3 °C' },
  { id: 'young', label: 'Mlada drevesa', limit: -7, text: 'okoli −7 °C' },
  { id: 'dormant', label: 'Mirovanje', limit: -13, text: '−13 do −15 °C' },
];
/** Koliko stopinj nad mejo še štejemo za »blizu« (izbira portala, zaradi negotovosti napovedi in mikrolege). */
export const FROST_MARGIN = 2;

/** 'below' | 'near' | 'above' | null */
export function frostState(tmin, limit) {
  if (!ok(tmin)) return null;
  if (tmin <= limit) return 'below';
  return tmin <= limit + FROST_MARGIN ? 'near' : 'above';
}

/** Oljčna muha (UC IPM): odrasle so aktivne približno med 16 in 35 °C; ličinke v plodu pri vročini nad ~32 °C večinoma poginejo. */
export const FLY = { activeMin: 16, activeMax: 35, hot: 32 };

function median(a) {
  const s = a.filter(ok).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Urne mediane čez modele: [{t, temp, precip, gust}]. */
export function hourlyMedian(fc) {
  const models = Object.values(fc?.models ?? {});
  return (fc?.times ?? []).map((t, i) => ({
    t,
    temp: median(models.map((m) => m.temp?.[i])),
    precip: median(models.map((m) => m.precip?.[i])),
    gust: median(models.map((m) => m.gust?.[i])),
  }));
}

const dayKeys = (todayKey, n) => Array.from({ length: n }, (_, i) => addDays(todayKey, i));

/** Ure v temperaturnem območju aktivnosti po dnevih; null, če je podatkov premalo. */
export function flyActiveHours(hours, todayKey, n = 3) {
  return dayKeys(todayKey, n).map((key) => {
    const h = hours.filter((x) => localDateKey(x.t) === key && ok(x.temp));
    return { key, hours: h.length >= 20 ? h.filter((x) => x.temp >= FLY.activeMin && x.temp <= FLY.activeMax).length : null };
  });
}

/** Število dni z Tmax ≥ meje v obdobju; `have` = dnevi s podatkom. */
export function hotDays(days, fromKey, toKey, limit = FLY.hot) {
  const w = days.filter((d) => d.key >= fromKey && d.key <= toKey && ok(d.tmax));
  return { count: w.filter((d) => d.tmax >= limit).length, have: w.length };
}

/** Pravila oken za opravila (izbira portala): podnevi, brez dežja; sunki v km/h. */
export const TASKS = [
  { id: 'harvest', label: 'Obiranje', maxGust: 40, minTemp: 0, maxTemp: 35, dryBefore: 6, text: 'brez dežja, tudi 6 ur pred tem (suhi plodovi), sunki pod 40 km/h' },
  { id: 'prune', label: 'Obrezovanje', maxGust: 40, minTemp: 3, maxTemp: 32, dryBefore: 0, text: 'brez dežja, vsaj 3 °C, sunki pod 40 km/h' },
  { id: 'work', label: 'Delo v oljčniku', maxGust: 50, minTemp: 0, maxTemp: 32, dryBefore: 0, text: 'brez dežja, 0–32 °C, sunki pod 50 km/h' },
];
export const WORK = { fromHour: 7, toHour: 18, minHours: 3, rainMm: 0.1 };

/**
 * Najdaljše neprekinjeno primerno okno posameznega dne.
 * @returns [{key, status:'ok'|'none'|'nodata', from?, to?, hours?}]  `to` je konec zadnje ure.
 */
export function taskWindows(hours, now, task, n = 3) {
  return dayKeys(localDateKey(now), n).map((key) => {
    let best = null; let run = []; let seen = 0; let expected = 0;
    const close = () => { if (run.length >= WORK.minHours && (!best || run.length > best.length)) best = run; run = []; };
    hours.forEach((h, i) => {
      if (localDateKey(h.t) !== key) return;
      const hour = localHour(h.t);
      if (hour < WORK.fromHour || hour >= WORK.toHour || h.t + 3600_000 <= now) return;
      expected += 1;
      const before = hours.slice(Math.max(0, i - task.dryBefore), i + 1);
      if (![h.temp, h.gust].every(ok) || before.some((x) => !ok(x.precip))) { close(); return; }
      seen += 1;
      const good = before.every((x) => x.precip < WORK.rainMm) && h.gust < task.maxGust && h.temp >= task.minTemp && h.temp <= task.maxTemp;
      if (good) run.push(h); else close();
    });
    close();
    if (best) return { key, status: 'ok', from: best[0].t, to: best.at(-1).t + 3600_000, hours: best.length };
    // brez okna smemo reči »ni primernega« samo, če imamo podatke za večino ur
    return { key, status: expected >= WORK.minHours && seen >= expected * 0.8 ? 'none' : expected < WORK.minHours ? 'past' : 'nodata' };
  });
}
