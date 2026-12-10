/**
 * Besedilni klimatološki povzetek in izvoz (CSV, JSON) – čiste funkcije.
 * Povzetek je sestavljen iz izračunanih vrednosti po pravilih, brez AI.
 */
import { compare, periodStats, shiftWindow } from './klima-stats.js';

const ok = (v) => v != null && Number.isFinite(v);
const num = (v, d = 1) => v.toFixed(d).replace('.', ',').replace('-', '−');
const MONTHS = ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
const date = (k) => { const [y, m, d] = k.split('-').map(Number); return `${d}. ${m}. ${y}`; };

/** Okno meseca (month 1–12) ali leta (month 0), obrezano na zadnji podatek; null, če podatkov še ni. */
export function briefWindow(year, month, lastKey) {
  const mm = String(month || 1).padStart(2, '0');
  const from = `${year}-${mm}-01`;
  const end = month ? `${year}-${mm}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}` : `${year}-12-31`;
  if (from > lastKey) return null;
  return { from, to: end > lastKey ? lastKey : end, year, month, partial: end > lastKey, label: month ? `${MONTHS[month - 1]} ${year}` : `leto ${year}` };
}

/** Mesto obdobja po temperaturi med vsemi leti niza (isto koledarsko okno). */
export function standing(map, win, firstYear) {
  const cur = periodStats(map, win.from, win.to).tmean;
  if (!ok(cur)) return null;
  const others = [];
  for (let y = firstYear; y <= Number(win.from.slice(0, 4)); y++) {
    if (y === win.year) continue;
    const w = shiftWindow(win, y - win.year);
    const v = periodStats(map, w.from, w.to).tmean;
    if (ok(v)) others.push({ year: y, v });
  }
  if (others.length < 20) return null;
  const warmer = others.filter((o) => o.v > cur).length;
  const colder = others.filter((o) => o.v < cur).length;
  return { count: others.length + 1, from: others[0].year, warmPlace: warmer + 1, coldPlace: colder + 1 };
}

export function makeBrief(map, win, period, firstYear) {
  const c = compare(map, win, period);
  const ref = `${period[0]}–${period[1]}`;
  const s = [];
  const name = win.label.charAt(0).toUpperCase() + win.label.slice(1);
  if (win.partial) s.push(`${name} še ni zaključen${win.month ? '' : 'o'}: podatki segajo do ${date(win.to)}, primerjava velja za isti del obdobja.`);
  const a = c.anom.tmean;
  if (!ok(c.cur.tmean)) s.push('Povprečne temperature zaradi manjkajočih podatkov ni mogoče izračunati.');
  else if (!ok(a)) s.push(`Povprečna temperatura je bila ${num(c.cur.tmean)} °C; normale za ${ref} ni mogoče izračunati.`);
  else {
    const how = Math.abs(a) < 0.5 ? 'blizu običajne' : `${num(Math.abs(a))} °C ${a > 0 ? 'nad' : 'pod'} običajno`;
    s.push(`Povprečna temperatura je bila ${num(c.cur.tmean)} °C, ${how} za obdobje ${ref}.`);
  }
  const st = standing(map, win, firstYear);
  if (st && st.warmPlace <= 5) s.push(`Po temperaturi je to ${st.warmPlace}. najtoplejše tako obdobje med ${st.count} leti od ${st.from}.`);
  else if (st && st.coldPlace <= 5) s.push(`Po temperaturi je to ${st.coldPlace}. najhladnejše tako obdobje med ${st.count} leti od ${st.from}.`);
  if (!ok(c.cur.precip)) s.push('Vsote padavin ni mogoče izračunati, ker manjkajo dnevi.');
  else if (!ok(c.pct)) s.push(`Padlo je ${num(c.cur.precip, 0)} mm padavin.`);
  else {
    const how = c.pct < 80 ? 'manj kot običajno' : c.pct > 120 ? 'več kot običajno' : 'približno običajno';
    s.push(`Padlo je ${num(c.cur.precip, 0)} mm padavin, ${num(c.pct, 0)} % normale (${how}).`);
  }
  const days = [['hot', 'vroči dnevi'], ['tropical', 'tropske noči'], ['frost', 'hladni dnevi']]
    .filter(([k]) => ok(c.cur[k]) && (c.cur[k] > 0 || c.ref.norm[k] >= 1))
    .map(([k, label]) => `${label} ${c.cur[k]}${ok(c.ref.norm[k]) ? ` (običajno ${num(c.ref.norm[k])})` : ''}`);
  if (days.length) s.push(`Značilni dnevi: ${days.join(', ')}.`);
  return { title: name, sentences: s, compare: c };
}

export function metadata({ location, win, period, generated }) {
  return {
    vir: 'Reanaliza ERA5 (Copernicus Climate Change Service) prek Open-Meteo Historical API',
    licenca: 'CC BY 4.0',
    vrsta_podatkov: 'modelska reanaliza, ne meritve',
    lokacija: location.label,
    zemljepisna_sirina: location.lat,
    zemljepisna_dolzina: location.lon,
    nadmorska_visina_m: location.elevation,
    obdobje: `${win.from} – ${win.to}`,
    referencno_obdobje: `${period[0]}–${period[1]}`,
    ustvarjeno: generated,
    portal: 'Vreme Koper – IKOPER43',
  };
}

export function dailyRows(map, win) {
  return [...map.values()].filter((d) => d.key >= win.from && d.key <= win.to).sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** CSV za slovenski Excel: podpičje, decimalna vejica; manjkajoča vrednost je prazno polje. */
export function toCsv(meta, rows) {
  const cell = (v) => (ok(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : '');
  return [
    ...Object.entries(meta).map(([k, v]) => `# ${k}: ${v}`),
    'datum;t_povprecna_C;t_najvisja_C;t_najnizja_C;padavine_mm',
    ...rows.map((d) => [d.key, cell(d.tmean), cell(d.tmax), cell(d.tmin), cell(d.p)].join(';')),
  ].join('\r\n');
}

export function toJson(meta, brief, rows) {
  const { cur, ref, anom, pct } = brief.compare;
  const pick = (o) => ({ povprecna_temperatura_C: o.tmean ?? null, padavine_mm: o.precip ?? null });
  return JSON.stringify({
    metapodatki: meta,
    povzetek: brief.sentences,
    vrednosti: pick(cur),
    normala: pick(ref.norm),
    anomalija_temperature_C: anom.tmean ?? null,
    padavine_delez_normale_odstotki: pct ?? null,
    dnevni_podatki: rows.map((d) => ({ datum: d.key, t_povprecna_C: d.tmean, t_najvisja_C: d.tmax, t_najnizja_C: d.tmin, padavine_mm: d.p })),
  }, null, 2);
}
