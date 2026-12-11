/** Podatki za stran verifikacije. Vse samo v pomnilniku, nalaga se po potrebi. */
import { fetchReadingsRange } from './sheets.js';
import { zonedMs, localDateKey } from './alerts-engine.js';
import { addDays } from './agro-water.js';
import { API_VARS, HORIZONS, DATA } from './verif-config.js';
import { stationHourly, stationDailyRain, previousRunsSeries, archiveSeries } from './verif-metrics.js';

const memo = new Map();
function once(key, fn) {
  if (!memo.has(key)) {
    const p = fn();
    memo.set(key, p);
    p.catch(() => memo.delete(key));
  }
  return memo.get(key);
}
export function clearCache() { memo.clear(); }

/** Obdobje [start, end): celi lokalni dnevi do včeraj. days = null → vse od začetka arhiva napovedi. */
export function periodRange(days, now = Date.now()) {
  const today = localDateKey(now);
  const first = days ? addDays(today, -days) : DATA.firstDay;
  return { start: zonedMs(first), end: zonedMs(today), first, last: addDays(today, -1) };
}

const yearsOf = (first, last) => {
  const out = [];
  for (let y = Number(first.slice(0, 4)); y <= Number(last.slice(0, 4)); y++) out.push(y);
  return out;
};

/** Meritve postaje: eno nalaganje na leto (tekoče in pretekla). */
export async function loadStation(range) {
  const chunks = await Promise.all(yearsOf(range.first, range.last).map((y) => once(`obs|${y}`, () =>
    fetchReadingsRange(new Date(y, 0, 1), new Date(y + 1, 0, 1), y))));
  const readings = chunks.flat().map((r) => ({ ...r, time: r.timeUtc ?? r.time }));
  return { obs: stationHourly(readings), obsRain: stationDailyRain(readings) };
}

async function getJson(url) {
  const res = await fetch(url);
  if (res.status === 429) throw new Error('Open-Meteo: dosežena je omejitev zahtevkov, poskusite pozneje');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Open-Meteo Previous Runs po koledarskih letih; samo zahtevana polja in horizonti. */
async function previousRuns(range, fields, horizonIds) {
  const hourly = fields.flatMap((f) => horizonIds.map((h) => {
    const { prevDay } = HORIZONS.find((x) => x.id === h);
    return `${API_VARS[f]}${prevDay ? `_previous_day${prevDay}` : ''}`;
  }));
  const chunks = await Promise.all(yearsOf(range.first, range.last).map((y) => {
    // en dan rezerve na robovih zaradi razlike med lokalnim časom in UTC
    const a = addDays(range.first > `${y}-01-01` ? range.first : `${y}-01-01`, -1);
    const b = range.last < `${y}-12-31` ? addDays(range.last, 1) : `${y}-12-31`;
    const params = new URLSearchParams({
      latitude: DATA.lat, longitude: DATA.lon, models: DATA.models.map((m) => m.id).join(','),
      hourly: hourly.join(','), wind_speed_unit: 'ms', timezone: 'UTC', start_date: a, end_date: b,
    });
    return once(`prev|${params}`, () => getJson(`https://previous-runs-api.open-meteo.com/v1/forecast?${params}`));
  }));
  return chunks.map((c) => c.hourly);
}

/** Lasten arhiv: posnetki, ki lahko pokrivajo obdobje (največ DATA.maxSnapshots najnovejših). */
async function ownSnapshots(range) {
  const index = await once('arch|index', async () => {
    const res = await fetch(`${DATA.archiveBase}archive/index.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Arhiv ni dostopen (HTTP ${res.status})`);
    return res.json();
  });
  const wanted = index.snapshots.filter((s) => {
    const t = Date.parse(s.fetchedAt);
    return t >= range.start - 8 * 86_400_000 && t < range.end;
  });
  const used = wanted.slice(-DATA.maxSnapshots);
  const snapshots = [];
  for (let i = 0; i < used.length; i += 6) {
    snapshots.push(...await Promise.all(used.slice(i, i + 6).map((s) => once(`arch|${s.file}`, () => getJson(`${DATA.archiveBase}${s.file}`)))));
  }
  return { snapshots, total: index.snapshots.length, truncated: wanted.length > used.length, since: index.snapshots[0]?.fetchedAt ?? null };
}

/**
 * Napovedi za izbrani vir.
 * @returns {Promise<{ series: (horizonId: string) => Record<string, Map>, info: object|null }>}
 */
export async function loadForecasts(source, range, fields, horizonIds) {
  if (source === 'archive') {
    const a = await ownSnapshots(range);
    return {
      info: a,
      series: (h) => Object.fromEntries(DATA.models.map((m) => [m.id, archiveSeries(a.snapshots, m.id, h)])),
    };
  }
  const chunks = await previousRuns(range, fields, horizonIds);
  return {
    info: null,
    series: (h) => Object.fromEntries(DATA.models.map((m) => [
      m.id, new Map(chunks.flatMap((c) => [...previousRunsSeries(c, m.id, h)])),
    ])),
  };
}
