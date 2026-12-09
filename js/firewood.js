/**
 * Meteorološka primernost za žaganje, cepljenje, spravilo in zlaganje drv (0–100).
 * Čiste funkcije. Luna NE vpliva na to oceno. Uteži/pragovi: firewood-config.js (hevristika).
 *
 * Vhod `hourly`: tabele po urah (enaka dolžina kot `times`, ms UTC): temp, feel, rh, wind, gust, dir,
 * precip, code, vis, cape, snowfall, soil (null, če ni na voljo). Hitrosti v km/h.
 */
import { FW, levelFor } from './firewood-config.js';
import { localDateKey, localHour, dayAt } from './alerts-engine.js';
import { sunriseSunset } from './astro.js';

const HOUR = 3600_000;
const ok = (v) => v != null && Number.isFinite(v);

/** Kosovno linearna interpolacija (točke naraščajoče po x; zunaj območja se drži robnih vrednosti). */
export function lin(x, pts) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}

function defaultSun(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const s = sunriseSunset(new Date(y, m - 1, d));
  return s ? { rise: s.sunrise.getTime(), set: s.sunset.getTime() } : null;
}

function daylightFactor(t, sun) {
  if (!sun) return null;
  const tw = FW.twilightMin * 60_000;
  const mid = t + HOUR / 2; // ura velja za sredino intervala
  if (mid >= sun.rise + tw && mid <= sun.set - tw) return 1;
  if (mid >= sun.rise - tw && mid <= sun.set + tw) return 0.5;
  return 0;
}

const levelFrom = (v, th, dir = 'up') => {
  let l = 0;
  th.forEach((x, i) => { if (dir === 'up' ? v >= x : v <= x) l = i + 1; });
  return l;
};

/** Kritične omejitve za eno uro → [{id, level, reason}]. */
function criticals(h, i, hr, mode, fwiByDay, alertEvents, t) {
  const c = FW.caps;
  const out = [];
  const gust = h.gust[i];
  if (ok(gust)) {
    const lv = levelFrom(gust, mode.gustKmh);
    if (lv) {
      const dir = h.dir[i];
      const bora = ok(dir) && dir >= c.boraDirDeg[0] && dir <= c.boraDirDeg[1];
      const jugo = ok(dir) && dir >= c.jugoDirDeg[0] && dir <= c.jugoDirDeg[1];
      out.push({ id: 'wind', level: lv, reason: `${bora ? 'močna burja' : jugo ? 'močno jugo' : 'nevarni sunki vetra'} (sunki ${Math.round(gust)} km/h)` });
    }
  }
  const code = h.code[i]; const precip = h.precip[i] ?? 0; const cape = h.cape[i];
  if (ok(code) && c.thunderCodes.includes(code)) out.push({ id: 'thunder', level: 3, reason: 'nevihta' });
  else if (ok(cape) && precip >= 0.1) {
    const lv = levelFrom(cape, mode.capeJkg);
    if (lv) out.push({ id: 'thunder', level: lv, reason: 'nevihtni potencial' });
  }
  const temp = h.temp[i]; const snow = h.snowfall[i] ?? 0;
  if (ok(code) && c.iceCodes.includes(code)) out.push({ id: 'ice', level: 3, reason: 'poledica (zmrznjen dež/rosenje)' });
  else if (snow > 0.1 || (ok(code) && c.snowCodes.includes(code))) out.push({ id: 'ice', level: 2, reason: 'sneg in možna poledica' });
  else if (ok(temp) && precip >= 0.1 && temp >= c.iceTempC[0] && temp <= c.iceTempC[1]) out.push({ id: 'ice', level: 2, reason: 'možna poledica' });
  if (ok(temp)) {
    const lv = levelFrom(temp, c.heatC);
    if (lv) out.push({ id: 'heat', level: lv, reason: lv >= 2 ? 'ekstremna vročina' : 'vročina' });
  }
  if (ok(h.feel[i])) {
    const lv = levelFrom(h.feel[i], c.coldFeelC, 'down');
    if (lv) out.push({ id: 'cold', level: lv, reason: 'huda zima (občutena temperatura)' });
  }
  const fwi = fwiByDay.get(localDateKey(t));
  if (ok(fwi)) {
    const lv = levelFrom(fwi, c.fwi);
    if (lv) out.push({ id: 'fire', level: lv, reason: 'visoka požarna ogroženost (FWI; ni uradna prepoved)' });
  }
  for (const ev of alertEvents) {
    if (ev.level >= 2 && c.alertHazards.includes(ev.hazard) && t >= ev.start - HOUR && t < ev.end) {
      out.push({ id: `alert-${ev.hazard}`, level: ev.level, reason: `aktivno lokalno opozorilo: ${ev.title.toLowerCase()}` });
    }
  }
  return out;
}

function groundSub(h, i) {
  const soil = h.soil?.[i];
  let proxy = null;
  if (i >= 72) {
    const sum = (a, b) => { let s = 0; for (let k = a; k < b; k++) s += h.precip[i - k - 1] ?? 0; return s; };
    const [w1, w2, w3] = FW.proxyWeights;
    proxy = w1 * sum(0, 24) + w2 * sum(24, 48) + w3 * sum(48, 72);
  }
  const rainSub = proxy == null ? null : lin(proxy, FW.curves.rainProxy);
  if (ok(soil)) return { terrain: 0.7 * lin(soil, FW.curves.soil) + 0.3 * (rainSub ?? lin(soil, FW.curves.soil)), source: 'soil', proxy };
  if (rainSub != null) return { terrain: rainSub, source: 'proxy', proxy };
  return { terrain: null, source: 'none', proxy };
}

/**
 * @param {object} input {now, times, hourly, mode:'yard'|'forest', fwi:[{dateKey,fwi}]|null, alerts:{events}|null, sun?:(dateKey)=>{rise,set}}
 */
export function evaluateFirewood(input) {
  const { now = Date.now(), times, hourly: h, mode: modeId = 'yard', fwi = null, alerts = null } = input;
  const mode = FW.modes[modeId] ?? FW.modes.yard;
  const sunFn = input.sun ?? defaultSun;
  const sunCache = new Map();
  const sunOf = (t) => { const k = localDateKey(t); if (!sunCache.has(k)) sunCache.set(k, sunFn(k)); return sunCache.get(k); };
  const fwiByDay = new Map((fwi ?? []).map((d) => [d.dateKey, d.fwi]));
  const events = alerts?.events ?? [];
  const W = mode.weights;
  const wSum = Object.values(W).reduce((a, b) => a + b, 0);
  const hasSoil = h.soil?.some(ok) ?? false;

  const hours = [];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (t < now - HOUR) continue;
    const sub = {};
    const miss = [];
    // Veter: sunki (60 %) + povprečje (40 %)
    if (ok(h.gust[i]) || ok(h.wind[i])) {
      const g = ok(h.gust[i]) ? lin(h.gust[i], FW.curves.gust) : null;
      const w = ok(h.wind[i]) ? lin(h.wind[i], FW.curves.wind) : null;
      sub.wind = g != null && w != null ? 0.6 * g + 0.4 * w : g ?? w;
    } else miss.push('wind');
    // Padavine: trenutne in naslednje 3 ure (polovična teža), sneg
    if (ok(h.precip[i])) {
      let next = 0;
      for (let k = 1; k <= 3; k++) next = Math.max(next, h.precip[i + k] ?? 0);
      let p = lin(Math.max(h.precip[i], next * 0.5), FW.curves.precip);
      if ((h.snowfall[i] ?? 0) > 0.1) p = Math.min(p, 20);
      sub.precip = p;
    } else miss.push('precip');
    // Temperatura / toplotna obremenitev (občutena temperatura)
    const feel = ok(h.feel[i]) ? h.feel[i] : h.temp[i];
    if (ok(feel)) sub.temp = Math.min(lin(feel, FW.curves.feelCold), lin(feel, FW.curves.feelHot));
    else miss.push('temp');
    // Vlažnost in razmočenost tal
    const g = groundSub(h, i);
    const rhSub = ok(h.rh[i]) ? lin(h.rh[i], FW.curves.rh) : null;
    if (g.terrain != null || rhSub != null) {
      sub.ground = g.terrain != null && rhSub != null ? 0.7 * g.terrain + 0.3 * rhSub : g.terrain ?? rhSub;
    } else miss.push('ground');
    // Svetloba
    const df = daylightFactor(t, sunOf(t));
    if (df != null) sub.light = df * 100; else miss.push('light');
    // Vidljivost
    if (ok(h.vis[i])) sub.vis = lin(h.vis[i], FW.curves.vis); else miss.push('vis');

    // Utežena vsota samo čez podprte dejavnike (utež se prerazporedi; manjkajoče navedemo)
    let acc = 0; let ws = 0;
    for (const k of Object.keys(W)) if (sub[k] != null) { acc += sub[k] * W[k]; ws += W[k]; }
    let base = ws >= wSum * 0.6 ? acc / ws : null; // premalo podatkov → brez ocene
    if (base != null) {
      // Najšibkejši člen: en zelo slab vremenski dejavnik (npr. dež) ne sme izginiti v povprečju
      const core = ['wind', 'precip', 'temp', 'ground'].map((k) => sub[k]).filter((v) => v != null);
      if (core.length) base = (1 - FW.weakestLink) * base + FW.weakestLink * Math.min(...core);
    }
    const crit = criticals(h, i, null, mode, fwiByDay, events, t);
    if (mode.groundCapBelow != null && g.terrain != null && g.terrain < mode.groundCapBelow) {
      crit.push({ id: 'mud', level: 1, reason: 'zelo razmočen teren (spolzka tla)' });
    }
    let cap = 100; let capReason = null;
    for (const c of crit) {
      const v = FW.capByLevel[c.level];
      if (v < cap) { cap = v; capReason = c.reason; }
    }
    const score = base == null ? null : Math.round(Math.min(base, cap));
    // Omejevalni dejavnik: kritična omejitev, ki dejansko zniža oceno, sicer najslabši utežen podindeks
    let limiter = null;
    if (base != null && cap < base) limiter = { kind: 'critical', text: capReason };
    else if (base != null) {
      let worst = null; let loss = 0;
      for (const k of Object.keys(W)) {
        if (sub[k] == null || sub[k] >= 70) continue;
        const l = (100 - sub[k]) * W[k];
        if (l > loss) { loss = l; worst = k; }
      }
      if (worst) limiter = { kind: 'factor', key: worst, text: FW.labels[worst] };
    }
    hours.push({
      t, dateKey: localDateKey(t), h: localHour(t), score, base: base == null ? null : Math.round(base), cap: cap < 100 ? cap : null,
      sub, missing: miss, limiter, daylight: df === 1 || df === 0.5, ground: g, criticals: crit,
      temp: h.temp[i], feel: h.feel[i], wind: h.wind[i], gust: h.gust[i], precip: h.precip[i],
    });
  }

  const current = hours.find((x) => x.t <= now && now < x.t + HOUR) ?? hours[0] ?? null;
  const horizon = hours.filter((x) => x.t < now + 72 * HOUR);

  // Dnevne ocene: povprečje dnevnih ur (današnji dan: samo preostale)
  const byDay = new Map();
  for (const x of hours) {
    if (!x.daylight || x.score == null) continue;
    if (x.t + HOUR <= now) continue;
    if (!byDay.has(x.dateKey)) byDay.set(x.dateKey, []);
    byDay.get(x.dateKey).push(x);
  }
  const daily = [];
  for (const [dateKey, hs] of byDay) {
    if (hs.length < FW.dayMinDaylightH && dateKey !== localDateKey(now)) continue;
    if (!hs.length) continue;
    const score = Math.round(hs.reduce((s, x) => s + x.score, 0) / hs.length);
    const worst = hs.reduce((a, b) => (b.score < a.score ? b : a));
    const crit = hs.some((x) => x.cap != null);
    daily.push({ dateKey, score, limiter: worst.limiter, critical: crit, hours: hs.length, t: hs[0].t });
  }
  daily.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  // Najboljše neprekinjeno okno (72 h): polna dnevna svetloba; med enakovrednimi (≥ 75 % najdaljšega) prvo
  const windows = []; let run = [];
  const flush = () => {
    if (run.length >= FW.windowMinHours) {
      const mean = run.reduce((s, x) => s + x.score, 0) / run.length;
      windows.push({ start: run[0].t, end: run[run.length - 1].t + HOUR, hours: run.length, mean: Math.round(mean) });
    }
    run = [];
  };
  for (const x of horizon) {
    const good = x.sub.light === 100 && x.score != null && x.score >= FW.windowMinScore;
    if (good && (!run.length || x.t === run[run.length - 1].t + HOUR)) run.push(x);
    else { flush(); if (good) run.push(x); }
  }
  flush();
  const maxLen = Math.max(0, ...windows.map((w) => w.hours));
  const best = windows.find((w) => w.hours >= 0.75 * maxLen) ?? null;

  const fullDays = daily.filter((d) => d.hours >= FW.dayMinDaylightH || d.dateKey === localDateKey(now));
  const bestDay = fullDays.length ? fullDays.reduce((a, b) => (b.score > a.score ? b : a)) : null;

  const limiter = current?.limiter ?? daily[0]?.limiter ?? null;
  const groundMode = hasSoil ? 'soil' : hours.some((x) => x.ground.source === 'proxy') ? 'proxy' : 'none';
  const wetness = current?.ground?.terrain != null ? Math.round(100 - current.ground.terrain) : null;

  const result = {
    now, mode: modeId, modeLabel: mode.label, hours, horizon, current, daily, window: best, bestDay,
    limiter, groundMode, wetness, anyData: horizon.some((x) => x.score != null),
  };
  result.headline = daily[0] ? daily[0].score : current?.score ?? null;
  result.level = result.headline == null ? null : levelFor(result.headline);
  result.summary = buildSummary(result);
  return result;
}

const hh = (ms) => `${localHour(ms)}.`;

function conditionText(r) {
  const today = r.hours.filter((x) => x.dateKey === (r.daily[0]?.dateKey ?? '') && x.daylight);
  if (!today.length) return '';
  const avg = (k) => { const v = today.map((x) => x[k]).filter(ok); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const parts = [];
  const rain = today.reduce((s, x) => s + (x.precip ?? 0), 0);
  parts.push(rain < 0.3 ? 'suho vreme' : rain < 3 ? 'občasne padavine' : 'padavine');
  const gust = Math.max(...today.map((x) => x.gust ?? 0));
  const w = avg('wind');
  if (gust >= 54) parts.push('močni sunki vetra');
  else if (w != null) parts.push(w <= 12 ? 'šibek veter' : w <= 25 ? 'zmeren veter' : 'močan veter');
  const f = avg('feel');
  if (f != null) parts.push(f < 0 ? 'mraz' : f < 5 ? 'hladno' : f <= 22 ? 'ugodne temperature za fizično delo' : f <= 28 ? 'toplo za fizično delo' : 'vroče za fizično delo');
  return `${parts[0][0].toUpperCase()}${parts[0].slice(1)}${parts.length > 1 ? `, ${parts.slice(1).join(' in ')}` : ''}.`;
}

export function buildSummary(r) {
  if (!r.anyData || r.headline == null) return 'Za oceno primernosti ni dovolj podatkov. To ne pomeni, da so pogoji dobri.';
  const isToday = r.daily[0]?.dateKey === localDateKey(r.now) || !r.daily[0];
  const out = [`Žaganje in priprava drv${isToday ? '' : ' (za jutri, danes se je delovni dan končal)'}: ${r.headline}/100 (${r.level.label.toLowerCase()}).`];
  if (r.window) {
    const w = r.window;
    out.push(`Najprimernejši čas ${dayAt(w.start, r.now)} med ${hh(w.start)} in ${hh(w.end)} uro.`);
  } else out.push('V naslednjih 72 urah ni sklenjenega primernega časovnega okna.');
  const c = conditionText(r);
  if (c) out.push(c);
  const limCrit = r.hours.find((x) => x.limiter?.kind === 'critical' && x.t >= r.now - HOUR && x.t < r.now + 24 * HOUR);
  if (limCrit) out.push(`Omejitev: ${limCrit.limiter.text}.`);
  const [d0, d1] = r.daily;
  if (d0 && d1 && d1.dateKey > d0.dateKey) {
    const diff = d1.score - d0.score;
    if (diff <= -15) out.push(`Jutri bodo pogoji slabši${d1.limiter ? ` (${d1.limiter.text})` : ''}.`);
    else if (diff >= 15) out.push('Jutri bodo pogoji boljši.');
  }
  return out.join(' ');
}
