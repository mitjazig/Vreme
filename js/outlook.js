/**
 * »Vreme na kratko« – deterministični povzetek iz urne napovedi (Open-Meteo)
 * in meritev postaje. Brez AI, brez izmišljenih vrednosti: če podatka ni,
 * se stavek izpusti.
 *
 * Vhod `hourly`: izhod fetchHourlyForecast() (km/h, mm, °C; samo prihodnje ure).
 * Vsi stavki so »napoved« ali »izračun«; izmerjene vrednosti so označene posebej.
 */
import { classifyDir } from './bora.js';
import { kmhToMs } from './weather-thresholds.js';
import { alertSentences, dayAt } from './alerts-engine.js';

const TZ = 'Europe/Ljubljana';
const dayFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ });
const hourFmt = new Intl.DateTimeFormat('sl-SI', { timeZone: TZ, hour: 'numeric' });
const wdayFmt = new Intl.DateTimeFormat('sl-SI', { timeZone: TZ, weekday: 'long' });

const dayKey = (d) => dayFmt.format(d);
const hourOf = (d) => Number(hourFmt.format(d).replace(/\D/g, ''));
const hh = (d) => `${hourOf(d)}.`;
const num = (v) => v != null && Number.isFinite(v);
const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;

const DIRS = ['severnik', 'severovzhodnik', 'vzhodnik', 'jugovzhodnik', 'južnik', 'jugozahodnik', 'zahodnik', 'severozahodnik'];
const dirName = (deg) => (num(deg) ? DIRS[Math.round(deg / 45) % 8] : null);

function skyWord(hours) {
  const codes = hours.map((h) => h.code).filter(num);
  if (!codes.length) return null;
  const m = avg(codes.map((c) => (c <= 1 ? 0 : c === 2 ? 1 : c === 3 ? 2 : 3)));
  if (m < 0.5) return 'večinoma sončno';
  if (m < 1.2) return 'delno oblačno';
  if (m < 2.2) return 'pretežno oblačno';
  return 'oblačno z vmesnimi padavinami';
}

/** Strnjena okna ur, ki ustrezajo pogoju. */
function windows(hours, pred) {
  const out = [];
  let cur = null;
  for (const h of hours) {
    if (pred(h)) {
      if (cur && h.time - cur.end <= 3600_000 * 1.01) { cur.end = h.time; cur.hours.push(h); }
      else { cur = { start: h.time, end: h.time, hours: [h] }; out.push(cur); }
    } else cur = null;
  }
  return out;
}

const isWet = (h) => (h.precip ?? 0) >= 0.1 && (h.precipProb ?? 100) >= 40;

function rainSentence(today) {
  const wins = windows(today, isWet);
  if (!wins.length) {
    const drizzle = today.some((h) => (h.code >= 51 && h.code <= 67) || (h.code >= 80 && h.code <= 82));
    return {
      text: drizzle ? 'Večjih padavin ne pričakujemo, možno le rahlo rosenje (količina zanemarljiva).' : 'Padavin ne pričakujemo.',
      rain: false,
    };
  }
  const first = wins[0];
  const last = wins[wins.length - 1];
  const mm = today.reduce((s, h) => s + (isWet(h) ? h.precip : 0), 0);
  const mmTxt = mm < 1 ? mm.toFixed(1) : Math.round(mm);
  const span = hh(first.start) === hh(new Date(last.end.getTime() + 3600_000))
    ? `okoli ${hh(first.start)} ure`
    : `med ${hh(first.start)} in ${hh(new Date(last.end.getTime() + 3600_000))} uro`;
  return { text: `Padavine pričakujemo ${span} (skupaj okoli ${mmTxt} mm).`, rain: true };
}

function windSentence(today) {
  const w = today.filter((h) => num(h.gust));
  if (w.length < 2) return null;
  const peak = w.reduce((a, b) => (b.gust > a.gust ? b : a));
  const type = classifyDir(peak.windDir, kmhToMs(peak.gust));
  const name = type === 'burja' || type === 'jugo' ? type : dirName(peak.windDir);
  if (peak.gust < 20) return { text: 'Veter bo šibak.', type };

  const k = Math.max(2, Math.floor(w.length / 3));
  const early = avg(w.slice(0, k).map((h) => h.gust));
  const late = avg(w.slice(-k).map((h) => h.gust));
  let trend = '';
  if (late <= early * 0.7 && early >= 20) trend = 'slabel';
  else if (late >= early * 1.3 && late >= 20) trend = 'krepil';
  const subj = (type === 'burja' || type === 'jugo')
    ? `${type[0].toUpperCase()}${type.slice(1)}`
    : (name ? `Veter (${name})` : 'Veter');
  const gust = `sunki do ${Math.round(peak.gust)} km/h`;
  let text;
  if (trend === 'slabel') text = `${subj} bo proti večeru slabel, ${gust}.`;
  else if (trend === 'krepil') text = `${subj} se bo krepil, ${gust}.`;
  else text = `${subj} bo najmočnejši okoli ${hh(peak.time)} ure, ${gust}.`;
  return { text, type, gust: peak.gust };
}

function stormSentence(today) {
  const thunder = today.filter((h) => h.code >= 95 || ((h.cape ?? 0) >= 1000 && (h.precipProb ?? 0) >= 40));
  if (!thunder.length) return null;
  const strong = thunder.some((h) => h.code >= 96 || (h.cape ?? 0) >= 2000);
  return {
    text: `Možne so nevihte (okoli ${hh(thunder[0].time)} ure${strong ? ', lokalno močnejše' : ''}).`,
    storm: true,
  };
}

function outdoorWindow(today) {
  const ok = windows(
    today.filter((h) => { const x = hourOf(h.time); return x >= 8 && x <= 20; }),
    (h) => !isWet(h)
      && (h.gust ?? 0) < 30
      && (h.code ?? 0) < 95
      && (h.feel ?? h.temp ?? 15) >= 8
      && (h.feel ?? h.temp ?? 15) <= 29,
  ).filter((w) => w.hours.length >= 2);
  if (!ok.length) return null;
  const best = ok.reduce((a, b) => (b.hours.length > a.hours.length ? b : a));
  const endH = new Date(best.end.getTime() + 3600_000);
  return { start: best.start, end: endH, text: `Najprimernejši čas za aktivnosti na prostem: med ${hh(best.start)} in ${hh(endH)} uro.` };
}

function trendSentence(hourly, todayKey, todayMax) {
  const days = new Map();
  for (const h of hourly) {
    const k = dayKey(h.time);
    if (k === todayKey) continue;
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(h);
  }
  const next = [...days.entries()].slice(0, 3).filter(([, hs]) => hs.length >= 18);
  if (!next.length) return null;
  const maxes = next.map(([, hs]) => Math.max(...hs.map((h) => h.temp).filter(num)));
  const ref = num(todayMax) ? todayMax : maxes[0];
  const diff = maxes[maxes.length - 1] - ref;
  let t = 'Temperature se v naslednjih dneh bistveno ne spremenijo';
  if (diff >= 3) t = 'V naslednjih dneh pričakujemo postopno otoplitev';
  else if (diff <= -3) t = 'V naslednjih dneh pričakujemo postopno ohladitev';
  const wet = next.filter(([, hs]) => hs.reduce((s, h) => s + (isWet(h) ? h.precip : 0), 0) >= 1)
    .map(([k]) => dayAt(new Date(`${k}T12:00:00`).getTime(), Date.now()));
  const rain = wet.length ? `, padavine so možne ${wet.join(' in ')}` : ', brez izrazitih padavin';
  return { text: `${t}${rain}.`, days: next.map(([k, hs], i) => ({ key: k, max: maxes[i] })) };
}

/**
 * @param {{ hourly: Array|null, latest?: object, summary?: object, now?: Date }} p
 * @returns {null | { forecastText: string, items: string[], todayMax: number|null }}
 */
export function buildOutlook({ hourly, summary, alerts = null, now = new Date() }) {
  if (!hourly?.length) return null;
  const todayKey = dayKey(now);
  const today = hourly.filter((h) => dayKey(h.time) === todayKey);
  const items = [];

  let todayMax = null;
  if (today.length) {
    const fcMax = Math.max(...today.map((h) => h.temp).filter(num));
    const measured = num(summary?.max) ? summary.max : -Infinity;
    todayMax = Math.max(fcMax, measured);
    const sky = skyWord(today.filter((h) => { const x = hourOf(h.time); return x >= 7 && x <= 20; }).length
      ? today.filter((h) => { const x = hourOf(h.time); return x >= 7 && x <= 20; }) : today);
    if (sky) items.push(`Danes bo ${sky}, najvišja temperatura okoli ${Math.round(todayMax)} °C.`);
    else items.push(`Najvišja temperatura danes okoli ${Math.round(todayMax)} °C.`);

    const rain = rainSentence(today);
    const storm = stormSentence(today);
    const wind = windSentence(today);
    // Lokalna opozorila (alerts-engine): glavna posebnost; podvojen stavek o vetru/nevihti izpustimo
    const alertLines = alertSentences(alerts, { max: 2 });
    const hz = new Set((alerts?.events ?? []).map((e) => e.hazard));
    if (alertLines.length) items.push(`Posebnost – ${alertLines[0][0].toLowerCase()}${alertLines[0].slice(1)}`);
    items.push(rain.text);
    if (storm && !hz.has('thunder')) items.push(storm.text);
    if (wind && !hz.has('bora') && !hz.has('jugo')) items.push(wind.text);
    if (alertLines[1]) items.push(`Še: ${alertLines[1][0].toLowerCase()}${alertLines[1].slice(1)}`);
    const win = outdoorWindow(today);
    if (win) items.push(win.text);
  }

  const tr = trendSentence(hourly, todayKey, todayMax);
  if (tr) items.push(tr.text);
  if (!items.length) return null;
  return { items, todayMax };
}
