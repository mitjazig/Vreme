/**
 * Klimatologija vetra iz urnih meritev postaje – čiste funkcije. Hitrosti v m/s.
 */
export const CALM_MS = 0.5;
export const SECTORS = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'];
export const SPEED_CLASSES = [
  { max: 2, label: '0,5–2 m/s', color: '#93c5fd' },
  { max: 5, label: '2–5 m/s', color: '#3b82f6' },
  { max: 10, label: '5–10 m/s', color: '#f59e0b' },
  { max: Infinity, label: 'nad 10 m/s', color: '#ef4444' },
];
/** Dan z burjo oz. jugom (definicija portala): vsaj ena meritev s sunkom ≥ 10 m/s iz sektorja. */
export const WIND_DAY_GUST = 10;
export const BORA_DIR = [0, 80];
export const JUGO_DIR = [100, 200];
const MIN_READINGS = 18;

const speedOk = (v) => v != null && Number.isFinite(v) && v >= 0 && v <= 70;
const dirOk = (v) => v != null && Number.isFinite(v) && v >= 0 && v <= 360;
export const sectorOf = (deg) => Math.floor((((deg % 360) + 360 + 11.25) % 360) / 22.5);

/** Vetrovna roža: deleži (%) po sektorjih in razredih hitrosti ter delež brezvetrja. */
export function windRose(readings) {
  const counts = SECTORS.map(() => SPEED_CLASSES.map(() => 0));
  let total = 0; let calm = 0; let sum = 0; let x = 0; let y = 0; let moving = 0;
  for (const r of readings) {
    if (!speedOk(r.windSpeed)) continue;
    const isCalm = r.windSpeed < CALM_MS;
    if (!isCalm && !dirOk(r.windDir)) continue;
    total += 1; sum += r.windSpeed;
    if (isCalm) { calm += 1; continue; }
    counts[sectorOf(r.windDir)][SPEED_CLASSES.findIndex((c) => r.windSpeed < c.max)] += 1;
    const a = (r.windDir * Math.PI) / 180;
    x += Math.cos(a); y += Math.sin(a); moving += 1;
  }
  if (!total) return null;
  const sectors = counts.map((c, i) => ({ name: SECTORS[i], parts: c.map((n) => (n / total) * 100), total: (c.reduce((a, b) => a + b, 0) / total) * 100 }));
  // krožna statistika: povprečna smer enotskih vektorjev in njihova dolžina (0 = brez prevladujoče smeri)
  const R = moving ? Math.hypot(x, y) / moving : 0;
  const meanDir = moving && R > 1e-9 ? ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 : null;
  const prevailing = moving ? sectors.reduce((a, b) => (b.total > a.total ? b : a)).name : null;
  return { n: total, calm: (calm / total) * 100, meanSpeed: sum / total, meanDir, R, prevailing, sectors };
}

const within = (d, [lo, hi]) => d >= lo && d <= hi;

/** Dnevi z burjo in jugom po letih; šteti so le dnevi z vsaj 18 meritvami sunkov in smeri. */
export function windDays(readings, dayKey) {
  const days = new Map();
  for (const r of readings) {
    if (!(r.time instanceof Date) || !speedOk(r.windGust) || !dirOk(r.windDir)) continue;
    const k = dayKey(r.time);
    const d = days.get(k) ?? { n: 0, bora: false, jugo: false, gust: 0 };
    d.n += 1;
    d.gust = Math.max(d.gust, r.windGust);
    if (r.windGust >= WIND_DAY_GUST) {
      if (within(r.windDir, BORA_DIR)) d.bora = true;
      if (within(r.windDir, JUGO_DIR)) d.jugo = true;
    }
    days.set(k, d);
  }
  const years = new Map();
  for (const [k, d] of days) {
    if (d.n < MIN_READINGS) continue;
    const y = Number(k.slice(0, 4));
    const o = years.get(y) ?? { year: y, valid: 0, bora: 0, jugo: 0, maxGust: 0 };
    o.valid += 1; o.bora += d.bora ? 1 : 0; o.jugo += d.jugo ? 1 : 0; o.maxGust = Math.max(o.maxGust, d.gust);
    years.set(y, o);
  }
  return [...years.values()].sort((a, b) => a.year - b.year);
}
