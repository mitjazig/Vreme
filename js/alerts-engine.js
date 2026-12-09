/**
 * Motor lokalnih opozoril – čiste funkcije (brez DOM-a in omrežja).
 * Pragovi so v alerts-config.js. Čas je v UTC (ms); lokalne ure se izračunajo z Intl
 * (Europe/Ljubljana), zato prehod med zimskim in poletnim časom deluje pravilno.
 *
 * Načelo: manjkajoč podatek NIKOLI ne pomeni odsotnosti nevarnosti. Detektor vrne `null`,
 * kadar ne more oceniti; takšna nevarnost je označena kot »ni podatkov«.
 */
import { classifyDir } from './bora.js';
import {
  T, HAZARDS, WINDOW_H, MERGE_GAP_H, STALE_AFTER_MIN, uncertaintyFor,
} from './alerts-config.js';

const TZ = 'Europe/Ljubljana';
const HOUR = 3600_000;
const kmhToMs = (v) => v / 3.6;
const ok = (v) => v != null && Number.isFinite(v);

/* ————— Lokalni čas ————— */
const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});
function localParts(ms) {
  const o = {};
  for (const p of partsFmt.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour };
}
export const localHour = (ms) => localParts(ms).h;
export const localMonth0 = (ms) => localParts(ms).m - 1;
export function localDateKey(ms) {
  const p = localParts(ms);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
/** Trenutek (ms UTC) za lokalni datum `YYYY-MM-DD` ob lokalni uri `hour` (DST-varno). */
export function zonedMs(dateKey, hour = 0) {
  const [y, m, d] = dateKey.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, hour);
  for (let k = 0; k < 2; k++) {
    const p = localParts(guess);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h);
    guess -= asUtc - Date.UTC(y, m - 1, d, hour);
  }
  return guess;
}
const dayDiff = (a, b) => {
  const [y1, m1, d1] = localDateKey(a).split('-').map(Number);
  const [y2, m2, d2] = localDateKey(b).split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
};
const hhFmt = new Intl.DateTimeFormat('sl-SI', { timeZone: TZ, hour: 'numeric' });
const wdFmt = new Intl.DateTimeFormat('sl-SI', { timeZone: TZ, weekday: 'long' });
const hh = (ms) => `${Number(hhFmt.format(new Date(ms)).replace(/\D/g, ''))}.`;

/* ————— Pomožne ————— */
const median = (arr) => {
  const v = arr.filter(ok).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
/** Zgornja mediana: pri sodem številu modelov vzamemo višjo stopnjo (ne podcenjujemo). */
const upperMedianLevel = (levels) => {
  const v = [...levels].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
};
const levelFrom = (value, thresholds, dir = 'up') => {
  let lvl = 0;
  thresholds.forEach((t, k) => { if (dir === 'up' ? value >= t : value <= t) lvl = k + 1; });
  return lvl;
};
/** Vsota arr[from..i]; null, če katera vrednost manjka. */
function sumRange(arr, from, i) {
  let s = 0;
  for (let k = from; k <= i; k++) {
    if (!ok(arr[k])) return null;
    s += arr[k];
  }
  return s;
}

/* ————— Detektorji: (s = serije modela, i = indeks ure, c = kontekst) → {level,value,note,unit?} | null ————— */
const DETECTORS = {
  bora: {
    worst: 'max', unit: 'km/h', minHours: T.boraMinHours,
    detect(s, i) {
      if (!ok(s.gust?.[i]) || !ok(s.dir?.[i])) return null;
      const type = classifyDir(s.dir[i], kmhToMs(s.gust[i]));
      const level = type === 'burja' ? levelFrom(s.gust[i], T.gustKmh) : 0;
      return { level, value: s.gust[i], note: `sunki ${Math.round(s.gust[i])} km/h, smer ${Math.round(s.dir[i])}°` };
    },
  },
  jugo: {
    worst: 'max', unit: 'km/h', minHours: T.jugoMinHours,
    detect(s, i) {
      if (!ok(s.gust?.[i]) || !ok(s.dir?.[i])) return null;
      const type = classifyDir(s.dir[i], kmhToMs(s.gust[i]));
      const level = type === 'jugo' ? levelFrom(s.gust[i], T.gustKmh) : 0;
      return { level, value: s.gust[i], note: `sunki ${Math.round(s.gust[i])} km/h, smer ${Math.round(s.dir[i])}°` };
    },
  },
  thunder: {
    worst: 'max', unit: 'J/kg', minHours: 1,
    detect(s, i) {
      if (!ok(s.cape?.[i])) return null;
      let level = levelFrom(s.cape[i], T.capeJkg);
      const notes = [`CAPE ${Math.round(s.cape[i])} J/kg`];
      if (ok(s.li?.[i])) {
        notes.push(`LI ${s.li[i].toFixed(1)}`);
        if (s.li[i] > T.liMax) level = Math.min(level, 1);
      }
      const code = s.code?.[i];
      const trigger = (s.precip?.[i] ?? 0) >= 0.2 || (s.showers?.[i] ?? 0) >= 0.2 || (code ?? 0) >= 95;
      if (!trigger) level = Math.min(level, 1);
      else notes.push('napovedane plohe/padavine');
      if ((code ?? 0) >= 95) level = Math.max(level, 1);
      if ((code ?? 0) >= 96) level = Math.min(3, level + 1);
      if (ok(s.cin?.[i]) && s.cin[i] >= T.cinStrongJkg) {
        level = Math.max(0, level - 1);
        notes.push(`CIN ${Math.round(s.cin[i])} J/kg zavira konvekcijo`);
      }
      if (ok(s.wind?.[i]) && ok(s.wind850?.[i]) && ok(s.dir?.[i]) && ok(s.dir850?.[i])) {
        const r = (d) => (d * Math.PI) / 180;
        const u = (v, d) => -kmhToMs(v) * Math.sin(r(d));
        const w = (v, d) => -kmhToMs(v) * Math.cos(r(d));
        const shear = Math.hypot(u(s.wind850[i], s.dir850[i]) - u(s.wind[i], s.dir[i]), w(s.wind850[i], s.dir850[i]) - w(s.wind[i], s.dir[i]));
        if (shear >= T.shearNoteMs && level >= 1) notes.push(`striženje spodnjih plasti ${shear.toFixed(0)} m/s`);
      }
      return { level, value: s.cape[i], note: notes.join(', ') };
    },
  },
  rainIntense: {
    worst: 'max', unit: 'mm/h', minHours: 1,
    detect(s, i, c) {
      if (!ok(s.precip?.[i])) return null;
      const rateLvl = levelFrom(s.precip[i], T.rainRateMmH);
      const sum6 = sumRange(s.precip, Math.max(c.i0, i - 5), i);
      const sumLvl = sum6 != null ? levelFrom(sum6, T.rain6hMm) : 0;
      const useSum = sumLvl > rateLvl;
      // Kumulativni prag se ohrani še ure po dežju; opozorilo velja samo, dokler dežuje.
      return {
        level: s.precip[i] >= 0.1 ? Math.max(rateLvl, sumLvl) : 0,
        value: useSum ? sum6 : s.precip[i],
        unit: useSum ? 'mm/6 h' : 'mm/h',
        note: `${s.precip[i].toFixed(1)} mm/h${sum6 != null ? `, v 6 h ${sum6.toFixed(0)} mm` : ''}`,
      };
    },
  },
  rainProlonged: {
    worst: 'max', unit: 'mm/24 h', minHours: T.rainProlongedMinHours, gapH: 6,
    detect(s, i, c) {
      if (!ok(s.precip?.[i])) return null;
      const s24 = sumRange(s.precip, Math.max(c.i0, i - 23), i);
      const s72 = sumRange(s.precip, Math.max(c.i0, i - 71), i);
      if (s24 == null && s72 == null) return null;
      const l24 = s24 != null ? levelFrom(s24, T.rain24hMm) : 0;
      const l72 = s72 != null ? levelFrom(s72, T.rain72hMm) : 0;
      const use72 = l72 > l24;
      return {
        level: s.precip[i] >= 0.1 ? Math.max(l24, l72) : 0,
        value: use72 ? s72 : s24,
        unit: use72 ? 'mm/72 h' : 'mm/24 h',
        note: `kumulativno od zdaj: 24 h ${s24 != null ? s24.toFixed(0) : '—'} mm, 72 h ${s72 != null ? s72.toFixed(0) : '—'} mm`,
      };
    },
  },
  frost: {
    worst: 'min', unit: '°C', minHours: 1,
    detect(s, i, c) {
      if (!ok(s.temp?.[i]) || !ok(s.cloud?.[i]) || !ok(s.wind?.[i])) return null;
      const month = localMonth0(c.times[i]);
      const hour = localHour(c.times[i]);
      const night = hour >= T.frostNightHours[0] || hour <= T.frostNightHours[1];
      if (!T.frostMonths.includes(month) || !night) {
        return { level: 0, value: s.temp[i], note: 'izven pozebne sezone ali ure' };
      }
      const clearCalm = s.cloud[i] <= T.frostClearCloudPct && s.wind[i] <= T.frostCalmWindKmh;
      const ground = s.temp[i] - (clearCalm ? T.frostClearCalmOffsetC : T.frostOtherOffsetC);
      const level = levelFrom(ground, T.frostGroundC, 'down');
      const dew = ok(s.dew?.[i]) ? `, rosišče ${s.dew[i].toFixed(1)} °C` : '';
      return {
        level,
        value: s.temp[i],
        note: `T 2 m ${s.temp[i].toFixed(1)} °C, ocena pri tleh ${ground.toFixed(1)} °C, oblačnost ${Math.round(s.cloud[i])} %, veter ${Math.round(s.wind[i])} km/h${dew}${clearCalm ? ' (jasno, mirno: sevalno ohlajanje)' : ''}`,
      };
    },
  },
  ice: {
    worst: 'min', unit: '°C', minHours: 1,
    detect(s, i, c) {
      if (!ok(s.temp?.[i]) || !ok(s.precip?.[i])) return null;
      const t = s.temp[i];
      const code = s.code?.[i];
      const prev6 = sumRange(s.precip, Math.max(0, i - 5), i);
      let level = 0;
      let note = `T 2 m ${t.toFixed(1)} °C`;
      if (T.iceCodes.includes(code)) { level = 3; note += ', zmrznjen dež/rosenje'; }
      else if (s.precip[i] >= 0.2 && t >= T.iceTempRangeC[0] && t <= T.iceTempRangeC[1]) { level = 2; note += `, padavine ${s.precip[i].toFixed(1)} mm`; }
      else if (prev6 != null && prev6 >= 0.5 && t <= 1 && (t <= 0 || (ok(s.soil?.[i]) && s.soil[i] <= 0))) { level = 1; note += ', mokra cesta ob zmrzovanju'; }
      return { level, value: t, note };
    },
  },
  heat: {
    worst: 'max', unit: '°C', minHours: 1,
    detect(s, i) {
      if (!ok(s.temp?.[i])) return null;
      return { level: levelFrom(s.temp[i], T.heatC), value: s.temp[i], note: `T ${s.temp[i].toFixed(1)} °C` };
    },
  },
  heatLoad: {
    worst: 'max', unit: '°C', minHours: 1,
    detect(s, i, c) {
      if (!ok(s.feel?.[i]) && !ok(s.temp?.[i])) return null;
      let level = 0;
      let value = null;
      let note = '';
      if (ok(s.feel?.[i])) {
        level = levelFrom(s.feel[i], T.heatLoadFeelC);
        value = s.feel[i];
        note = `občutena ${s.feel[i].toFixed(1)} °C`;
      }
      const hour = localHour(c.times[i]);
      if (ok(s.temp?.[i]) && (hour >= 22 || hour <= 6) && s.temp[i] >= T.tropicalNightC && level < 1) {
        level = 1; value = s.temp[i]; note = `tropska noč, T ${s.temp[i].toFixed(1)} °C`;
      }
      return { level, value: value ?? s.temp[i], note: note || `T ${s.temp[i].toFixed(1)} °C` };
    },
  },
  cold: {
    worst: 'min', unit: '°C', minHours: 1,
    detect(s, i) {
      const v = ok(s.feel?.[i]) ? s.feel[i] : s.temp?.[i];
      if (!ok(v)) return null;
      return { level: levelFrom(v, T.coldFeelC, 'down'), value: v, note: `občutena ${v.toFixed(1)} °C` };
    },
  },
  fog: {
    worst: 'min', unit: 'm', minHours: 1,
    detect(s, i) {
      if (!ok(s.vis?.[i])) return null;
      // Samo vidljivost modela je nezanesljiva: megla zahteva še nasičen zrak (T − rosišče majhna) in šibek veter.
      const sat = ok(s.temp?.[i]) && ok(s.dew?.[i]) ? s.temp[i] - s.dew[i] <= T.fogMaxDewDepressionC : true;
      const calm = ok(s.wind?.[i]) ? s.wind[i] <= T.fogMaxWindKmh : true;
      const level = sat && calm ? levelFrom(s.vis[i], T.visibilityM, 'down') : 0;
      return { level, value: s.vis[i], note: `vidljivost ${Math.round(s.vis[i])} m${ok(s.dew?.[i]) && ok(s.temp?.[i]) ? `, T − rosišče ${(s.temp[i] - s.dew[i]).toFixed(1)} °C` : ''}` };
    },
  },
  waves: {
    worst: 'max', unit: 'm', minHours: 1,
    detect(s, i) {
      if (!ok(s.wave?.[i])) return null;
      return { level: levelFrom(s.wave[i], T.waveM), value: s.wave[i], note: `val ${s.wave[i].toFixed(1)} m` };
    },
  },
  tide: {
    worst: 'max', unit: 'm', minHours: 1,
    detect(s, i) {
      if (!ok(s.seaLevel?.[i])) return null;
      return { level: levelFrom(s.seaLevel[i], T.seaLevelM), value: s.seaLevel[i], note: `gladina ${s.seaLevel[i] >= 0 ? '+' : ''}${s.seaLevel[i].toFixed(2)} m nad srednjo` };
    },
  },
  pressure: {
    worst: 'abs', unit: 'hPa/3 h', minHours: 1,
    detect(s, i) {
      if (i < 3 || !ok(s.pressure?.[i]) || !ok(s.pressure?.[i - 3])) return null;
      const d = s.pressure[i] - s.pressure[i - 3];
      let level = d <= T.pressureFall3hHpa[0] ? levelFrom(d, T.pressureFall3hHpa, 'down') : (d >= T.pressureRise3hHpa ? 1 : 0);
      const windy = ok(s.gust?.[i]) && s.gust[i] >= T.gustKmh[0];
      if (!windy) level = Math.min(level, 1);
      return { level, value: d, note: `${d >= 0 ? 'porast' : 'padec'} tlaka ${d >= 0 ? '+' : ''}${d.toFixed(1)} hPa/3 h${windy ? ', s krepitvijo vetra' : ''}` };
    },
  },
};

/** Serije posameznega vira za dani nevarnosti (modeli ali morje). */
const SOURCES = {
  marine: ['waves', 'tide'],
};

/* ————— Združevanje v dogodke ————— */
function betterEntry(a, b, worst) {
  if (!a) return b;
  if (b.level !== a.level) return b.level > a.level ? b : a;
  if (worst === 'min') return b.value < a.value ? b : a;
  if (worst === 'abs') return Math.abs(b.value) > Math.abs(a.value) ? b : a;
  return b.value > a.value ? b : a;
}

function groupEvents(entries, def, times) {
  const gap = def.gapH ?? MERGE_GAP_H;
  const flagged = entries.filter((e) => e && e.level >= 1);
  const groups = [];
  let cur = null;
  for (const e of flagged) {
    if (cur && e.i - cur.last <= gap + 1) {
      cur.items.push(e);
      cur.last = e.i;
    } else {
      cur = { first: e.i, last: e.i, items: [e] };
      groups.push(cur);
    }
  }
  return groups
    .filter((g) => (g.last - g.first + 1) >= def.minHours)
    .map((g) => {
      let best = null;
      for (const it of g.items) best = betterEntry(best, it, def.worst);
      // Pri enakih vrednostih vzemi sredino vrha (ne prve ure)
      const ties = g.items.filter((it) => it.level === best.level && it.value === best.value);
      const peak = ties[Math.floor(ties.length / 2)];
      return {
        firstIdx: g.first,
        lastIdx: g.last,
        start: times[g.first],
        end: times[g.last] + HOUR,
        level: Math.max(...g.items.map((x) => x.level)),
        peakTime: times[peak.i],
        peakValue: peak.value,
        unit: peak.unit ?? def.unit,
        note: peak.note,
        hours: g.last - g.first + 1,
      };
    });
}

/* ————— Hazard evaluation ————— */
function evaluateHazard(id, input, ctx) {
  const def = DETECTORS[id];
  const sources = SOURCES.marine.includes(id)
    ? (input.marine ? { 'Open-Meteo Marine': input.marine } : {})
    : input.models;
  const per = {};
  for (const [name, s] of Object.entries(sources)) {
    const entries = [];
    let any = false;
    for (const i of ctx.idx) {
      const r = def.detect(s, i, { ...ctx, times: s.times ?? ctx.times });
      if (r) { any = true; entries.push({ i, ...r }); } else entries.push(null);
    }
    if (any) per[name] = entries;
  }
  const names = Object.keys(per);
  if (!names.length) return { status: 'nodata', events: [] };

  const entries = ctx.idx.map((i, k) => {
    const avail = names.map((n) => per[n][k]).filter(Boolean);
    if (!avail.length) return null;
    let level = upperMedianLevel(avail.map((a) => a.level));
    // Ocena samo enega modela ne more doseči najvišje stopnje (brez potrditve drugih virov).
    if (!ctx.marineSource && names.length === 1) level = Math.min(level, T.singleModelMaxLevel);
    const lead = avail.filter((a) => a.level === level)[0] ?? avail[0];
    return {
      i,
      level,
      value: median(avail.map((a) => a.value)),
      unit: lead.unit,
      note: lead.note,
    };
  });
  const events = groupEvents(entries, def, ctx.times).map((ev) => {
    const lo = Math.max(0, ev.firstIdx - 1);
    const hi = ev.lastIdx + 1;
    const agreeNames = names.filter((n) => per[n].some((e, k) => e && e.level >= 1 && ctx.idx[k] >= lo && ctx.idx[k] <= hi));
    const unc = uncertaintyFor(agreeNames.length, names.length);
    return {
      hazard: id,
      title: HAZARDS[id].title,
      icon: HAZARDS[id].icon,
      ...ev,
      agreement: { agree: agreeNames.length, total: names.length, models: agreeNames, available: names },
      uncertainty: unc,
    };
  });
  return { status: 'ok', events, models: names };
}

function evaluateFire(input) {
  if (!input.fwi?.length) return { status: 'nodata', events: [] };
  const lo = input.now - 12 * HOUR;
  const hi = input.now + WINDOW_H * HOUR;
  const days = input.fwi
    .filter((d) => d.fwi != null)
    .map((d) => ({ ...d, start: zonedMs(d.dateKey, 0), end: zonedMs(addDay(d.dateKey), 0) }))
    .filter((d) => d.end > lo && d.start < hi)
    .sort((a, b) => a.start - b.start);
  if (!days.length) return { status: 'nodata', events: [] };
  const events = [];
  let cur = null;
  for (const d of days) {
    const level = levelFrom(d.fwi, T.fwi);
    if (level >= 1) {
      if (cur && d.start - cur.end <= 1000) { cur.days.push({ ...d, level }); cur.end = d.end; }
      else { cur = { start: d.start, end: d.end, days: [{ ...d, level }] }; events.push(cur); }
    } else cur = null;
  }
  return {
    status: 'ok',
    models: ['FWI'],
    events: events.map((e) => {
      const peak = e.days.reduce((a, b) => (b.fwi > a.fwi ? b : a));
      return {
        hazard: 'fire',
        title: HAZARDS.fire.title,
        icon: HAZARDS.fire.icon,
        start: e.start,
        end: e.end,
        level: Math.max(...e.days.map((d) => d.level)),
        peakTime: peak.start + 15 * HOUR,
        peakValue: peak.fwi,
        unit: 'FWI',
        note: `FWI ${peak.fwi.toFixed(1)} (poldne, dnevni indeks)`,
        hours: Math.round((e.end - e.start) / HOUR),
        agreement: { agree: 1, total: 1, models: ['FWI'], available: ['FWI'] },
        uncertainty: { label: 'srednja', note: 'dnevni indeks iz ene napovedi' },
        daily: true,
      };
    }),
  };
}
function addDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Neskladje modelov: razlike med ECMWF/ICON/GFS v prvih 48 urah (samo informativno, stopnja 1). */
function evaluateDisagree(input, ctx) {
  const names = Object.keys(input.models);
  if (names.length < 2) return { status: 'nodata', events: [] };
  const entries = ctx.idx.map((i) => {
    if (ctx.times[i] > input.now + T.disagreeHorizonH * HOUR) return null;
    const get = (k) => names.map((n) => input.models[n][k]?.[i]).filter(ok);
    const temps = get('temp');
    const gusts = get('gust');
    const notes = [];
    if (temps.length >= 2 && Math.max(...temps) - Math.min(...temps) >= T.disagreeTempC) {
      notes.push(`temperatura se razlikuje za ${(Math.max(...temps) - Math.min(...temps)).toFixed(1)} °C`);
    }
    if (gusts.length >= 2 && Math.max(...gusts) >= T.disagreeGustMinKmh && Math.max(...gusts) - Math.min(...gusts) >= T.disagreeGustKmh) {
      notes.push(`sunki se razlikujejo za ${Math.round(Math.max(...gusts) - Math.min(...gusts))} km/h`);
    }
    const r3 = names.map((n) => sumRange(input.models[n].precip ?? [], Math.max(0, i - 2), i)).filter(ok);
    if (r3.length >= 2 && Math.max(...r3) - Math.min(...r3) >= T.disagreeRain3hMm) {
      notes.push(`padavine (3 h) se razlikujejo za ${(Math.max(...r3) - Math.min(...r3)).toFixed(0)} mm`);
    }
    if (!notes.length) return { i, level: 0, value: 0, note: '' };
    return { i, level: 1, value: notes.length, note: notes.join('; ') };
  });
  const def = { worst: 'max', unit: '', minHours: 2 };
  const events = groupEvents(entries, def, ctx.times).map((ev) => ({
    hazard: 'disagree',
    title: HAZARDS.disagree.title,
    icon: HAZARDS.disagree.icon,
    ...ev,
    unit: '',
    agreement: { agree: names.length, total: names.length, models: names, available: names },
    uncertainty: { label: 'visoka', note: 'modeli se razhajajo' },
  }));
  return { status: 'ok', events, models: names };
}

/** Korelacija gladine modela z astronomsko plimo: ali je gladina uporabna za opozorila. */
export function validateSeaLevel(marine, astro) {
  if (!marine?.seaLevel || !astro?.times?.length) return { ok: false, r: null, reason: 'ni podatkov za primerjavo' };
  const a = [];
  const b = [];
  marine.times.forEach((t, i) => {
    const k = astro.times.indexOf(t);
    if (k >= 0 && ok(marine.seaLevel[i]) && ok(astro.level[k])) { a.push(marine.seaLevel[i]); b.push(astro.level[k]); }
  });
  if (a.length < 24) return { ok: false, r: null, reason: 'premalo skupnih ur za primerjavo' };
  const ma = a.reduce((s, v) => s + v, 0) / a.length;
  const mb = b.reduce((s, v) => s + v, 0) / b.length;
  let num = 0; let da = 0; let db = 0;
  for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  const r = da && db ? num / Math.sqrt(da * db) : null;
  return { ok: r != null && r >= T.minSeaLevelCorrelation, r, reason: r == null ? 'ni variance' : `korelacija z astronomsko plimo r = ${r.toFixed(2)}` };
}

/* ————— Glavna funkcija ————— */
/**
 * @param {object} input
 *   now, fetchedAt, times[], models{ECMWF:{temp:[],...}}, marine{times,wave,seaLevel}|null,
 *   tideAstro{times,level}|null, fwi[{dateKey,fwi}]|null, errors{}
 */
export function evaluateAlerts(input) {
  const now = input.now ?? Date.now();
  const times = input.times ?? [];
  const idx = [];
  times.forEach((t, i) => { if (t >= now - HOUR && t <= now + WINDOW_H * HOUR) idx.push(i); });
  const ctx = { times, idx, i0: idx.length ? idx[0] : 0 };

  const hazards = {};
  const events = [];
  const hasModels = input.models && Object.keys(input.models).length > 0 && idx.length > 0;

  for (const id of Object.keys(DETECTORS)) {
    if (id === 'tide') {
      const v = validateSeaLevel(input.marine, input.tideAstro);
      if (!v.ok) {
        hazards[id] = { status: 'disabled', title: HAZARDS[id].title, reason: `Gladina morja ni uporabljena: ${v.reason}.`, events: [] };
        continue;
      }
    }
    const isMarine = SOURCES.marine.includes(id);
    if (!(isMarine ? input.marine : hasModels)) {
      hazards[id] = { status: 'nodata', title: HAZARDS[id].title, events: [] };
      continue;
    }
    const r = evaluateHazard(id, input, isMarine ? { ...ctx, marineSource: true, times: input.marine.times, idx: marineIdx(input.marine.times, now) } : ctx);
    hazards[id] = { title: HAZARDS[id].title, ...r };
    events.push(...r.events);
  }
  const fire = evaluateFire({ ...input, now });
  hazards.fire = { title: HAZARDS.fire.title, ...fire };
  events.push(...fire.events);
  if (hasModels) {
    const d = evaluateDisagree({ ...input, now }, ctx);
    hazards.disagree = { title: HAZARDS.disagree.title, ...d };
    events.push(...d.events);
  } else {
    hazards.disagree = { status: 'nodata', title: HAZARDS.disagree.title, events: [] };
  }

  events.sort((a, b) => (b.level - a.level) || (a.start - b.start));
  const stale = input.fetchedAt != null && now - input.fetchedAt > STALE_AFTER_MIN * 60_000;
  const nodata = Object.entries(hazards).filter(([, h]) => h.status === 'nodata').map(([k]) => k);
  const anyData = Object.values(hazards).some((h) => h.status === 'ok');
  return {
    now,
    fetchedAt: input.fetchedAt ?? null,
    stale,
    anyData,
    events,
    active: events.filter((e) => e.start <= now && e.end > now),
    hazards,
    noData: nodata,
    top: events.find((e) => e.hazard !== 'disagree') ?? null,
    errors: input.errors ?? {},
  };
}
function marineIdx(times, now) {
  const out = [];
  times.forEach((t, i) => { if (t >= now - HOUR && t <= now + WINDOW_H * HOUR) out.push(i); });
  return out;
}

/* ————— Besedila ————— */
const WD_GEN = { ponedeljek: 'ponedeljka', torek: 'torka', sreda: 'srede', četrtek: 'četrtka', petek: 'petka', sobota: 'sobote', nedelja: 'nedelje' };
const WD_ACC = { sreda: 'sredo', sobota: 'soboto', nedelja: 'nedeljo' };
/** »v petek«, »v sredo«; danes/jutri brez predloga. */
export function dayAt(ms, now) {
  const w = dayWord(ms, now);
  return w === 'danes' || w === 'jutri' ? w : `v ${WD_ACC[w] ?? w}`;
}
/** Za začetek/konec obdobja: »danes«, »jutri«, »petka«. */
export function dayFromTo(ms, now) {
  const w = dayWord(ms, now);
  return w === 'danes' || w === 'jutri' ? w : (WD_GEN[w] ?? w);
}
export function dayWord(ms, now) {
  const d = dayDiff(now, ms);
  if (d <= 0) return 'danes';
  if (d === 1) return 'jutri';
  return wdFmt.format(new Date(ms));
}

/** Kratek opis časa: »danes med 18. in 23. uro« */
export function whenText(ev, now) {
  const active = ev.start <= now && ev.end > now;
  const endTxt = hh(ev.end);
  const sameDay = dayDiff(ev.start, ev.end - 1) === 0;
  const day = dayAt(Math.max(ev.start, now), now);
  if (ev.daily) return `${day} (dnevni indeks)`;
  const midnight = localHour(ev.end) === 0;
  const endPhrase = midnight ? 'polnoči' : `${endTxt} ure`;
  if (active) return sameDay || midnight ? `zdaj do ${endPhrase}` : `zdaj do ${dayFromTo(ev.end - 1, now)} ${endTxt} ure`;
  if (sameDay && midnight) return `${day} od ${hh(ev.start)} ure do polnoči`;
  if (sameDay) return `${day} med ${hh(ev.start)} in ${endTxt} uro`;
  return `od ${dayFromTo(ev.start, now)} ${hh(ev.start)} ure do ${dayFromTo(ev.end - 1, now)} ${endTxt} ure`;
}

const fmtVal = (ev) => {
  if (ev.peakValue == null) return '';
  const v = Math.abs(ev.peakValue) >= 100 ? Math.round(ev.peakValue) : Math.round(ev.peakValue * 10) / 10;
  return `${String(v).replace('.', ',')} ${ev.unit}`.trim();
};
export { fmtVal as formatPeakValue };

/** Stavek(-ki) za dnevni povzetek iz najpomembnejših dogodkov (brez AI). */
export function alertSentences(result, { max = 2 } = {}) {
  if (!result?.anyData) return [];
  const evs = result.events.filter((e) => e.hazard !== 'disagree' && e.hazard !== 'pressure').slice(0, max);
  return evs.map((ev) => {
    const when = whenText(ev, result.now);
    const peak = ev.daily ? '' : ` (vrh okoli ${hh(ev.peakTime)}, ${fmtVal(ev)})`;
    const unc = ev.uncertainty.label === 'visoka' ? ' Napoved je negotova.' : '';
    return `${ev.title}: ${when}${peak}.${unc}`;
  });
}
