/** Kartica »Žaganje in priprava drv« (Za gušt): vreme (0–100) + ločen lunin koledar (izročilo). */
import { FW, levelFor } from './firewood-config.js';
import { evaluateFirewood } from './firewood.js';
import { loadFirewoodInput } from './firewood-data.js';
import { currentMoon, moonCalendar, nextFavourable, combineCalendar, TRADITION, USES, NO_RULE } from './moon-wood.js';

const TZ = 'Europe/Ljubljana';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dShort = (d) => new Date(d).toLocaleDateString('sl-SI', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
const dLong = (d) => new Date(d).toLocaleDateString('sl-SI', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const clock = (ms) => new Date(ms).toLocaleTimeString('sl-SI', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

let mode = 'yard';           // samo v pomnilniku (brez trajnega shranjevanja)
let input = null;

const MOON_COLOR = { ugodno: '#a78bfa', nevtralno: 'rgba(148,163,184,.55)' };

function strip(r) {
  const hs = r.horizon;
  if (!hs.length) return '';
  const cells = hs.map((x) => {
    const color = x.score == null ? 'rgba(148,163,184,.25)' : levelFor(x.score).color;
    const op = x.daylight ? 1 : 0.28;
    const t = `${dShort(x.t)} ${x.h}. ura: ${x.score ?? '–'}/100${x.limiter ? ` · ${x.limiter.text}` : ''}${x.daylight ? '' : ' (noč)'}`;
    return `<span class="fw-cell" style="background:${color};opacity:${op};height:${x.score == null ? 20 : 20 + Math.round(x.score * 0.3)}%" title="${esc(t)}"></span>`;
  }).join('');
  const ticks = hs.filter((x) => x.h === 0).map((x) => `<span class="fw-tick" style="left:${(hs.indexOf(x) / hs.length) * 100}%">${esc(new Date(x.t).toLocaleDateString('sl-SI', { timeZone: TZ, weekday: 'short' }))}</span>`).join('');
  return `<div class="fw-strip" role="img" aria-label="Urna primernost za naslednjih 72 ur">${cells}</div><div class="fw-ticks">${ticks}</div>`;
}

function dayRows(combined) {
  return combined.map((c) => {
    const w = c.weather; const lvl = levelFor(w.score);
    const moon = c.moon;
    const m = moon ? `<span class="fw-moon-dot" style="color:${MOON_COLOR[moon.uses.fellFirewood.rating] ?? '#94a3b8'}" title="Luna (izročilo): ${moon.uses.fellFirewood.rating}">${moon.moon.emoji}</span>` : '';
    return `<li class="fw-day${c.both ? ' fw-day--both' : ''}">
      <span class="fw-day__name">${esc(dShort(w.t))}</span>
      <span class="fw-day__score" style="color:${lvl.color}">${w.score}</span>
      <span class="fw-day__why">${esc(w.critical ? `omejitev: ${w.limiter?.text ?? 'kritični dejavnik'}` : w.limiter?.text ?? 'brez omejitev')}</span>
      ${m}${c.both ? '<span class="fw-star" title="Dobro vreme in po izročilu ugodna Luna">★</span>' : ''}
    </li>`;
  }).join('');
}

function moonSection(cur, cal) {
  const m = cur.moon;
  const nf = nextFavourable(cal);
  const rate = cur.uses.fellFirewood;
  const nfText = !nf ? 'v naslednjih 30 dneh ni ugodnega obdobja'
    : nf.active ? `trenutno obdobje traja do ${dShort(nf.to.date)}`
      : `${dShort(nf.from.date)} – ${dShort(nf.to.date)}`;
  const grid = cal.map((d) => {
    const r = d.uses.fellFirewood.rating;
    return `<span class="fw-mcell" style="--mc:${MOON_COLOR[r]}" title="${esc(dLong(d.date))}: ${esc(d.moon.name)}, ${r} (${esc(d.uses.fellFirewood.note)})"><span class="fw-mcell__d">${new Date(d.date).toLocaleDateString('sl-SI', { timeZone: TZ, day: 'numeric' })}</span><span class="fw-mcell__e">${d.moon.emoji}</span></span>`;
  }).join('');
  const uses = USES.map((u) => {
    const x = cur.uses[u.id];
    return `<tr><th scope="row">${u.label}</th><td>${x.rating ? `<span class="fw-pill fw-pill--${x.rating}">${x.rating}</span>` : `<span class="muted">${NO_RULE}</span>`}</td></tr>`;
  }).join('');
  return `
    <div class="fw-moon">
      <div class="fw-moon__now"><span class="fw-moon__emoji" aria-hidden="true">${m.emoji}</span>
        <div><strong>${esc(m.name)}</strong> · ${m.illum} % osvetljena · ${m.waxing ? 'rastoča' : 'pojemajoča'} · star ${m.age.toFixed(1).replace('.', ',')} dni<br>
        <span class="muted">Mlaj ${esc(dShort(m.nextNew))} · polna luna ${esc(dShort(m.nextFull))}</span></div></div>
      <p class="fw-moon__rate">Tradicionalna primernost za sečnjo kurjave danes: <span class="fw-pill fw-pill--${rate.rating}">${rate.rating}</span> <span class="muted">(${esc(rate.note)})</span><br>
        Naslednje ugodno obdobje: <strong>${esc(nfText)}</strong></p>
      <table class="fw-uses"><tbody>${uses}</tbody></table>
      <div class="fw-mgrid" role="list" aria-label="Lunin koledar za 30 dni">${grid}</div>
      <p class="fw-legend"><span class="fw-pill fw-pill--ugodno">ugodno</span> pojemajoča Luna · <span class="fw-pill fw-pill--nevtralno">nevtralno</span> rastoča Luna (izročilo ne podaja pravila)</p>
      <p class="fw-note">Izročilo: ${esc(TRADITION.name)}. ${esc(TRADITION.disclaimer)}
        <br>Viri: ${TRADITION.sources.map((s) => `<a class="inline-link" href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(' · ')}
        · Raziskave: ${TRADITION.science.map((s) => `<a class="inline-link" href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(' · ')}</p>
    </div>`;
}

function render() {
  const el = document.getElementById('firewood-content');
  if (!el || !input) return;
  const r = evaluateFirewood({ ...input, mode });
  const sub = document.getElementById('firewood-sub');
  if (sub) sub.textContent = `${r.modeLabel} · napoved ${clock(input.fetchedAt)}`;
  const nowDate = new Date(input.now);
  const cal = moonCalendar(nowDate, 30);
  const cur = currentMoon(nowDate);
  const combined = combineCalendar(r.daily, cal, FW.windowMinScore);
  const toggle = `<div class="fw-toggle" role="group" aria-label="Kje delate">
    ${Object.entries(FW.modes).map(([id, m]) => `<button type="button" class="fw-toggle__btn" data-fw-mode="${id}" aria-pressed="${id === mode}">${esc(m.label)}</button>`).join('')}</div>`;
  const wet = r.wetness == null ? '' : `<span class="fw-chip">Razmočenost tal ${r.wetness} % <em>${r.groundMode === 'soil' ? '(vlažnost tal)' : '(približek iz padavin)'}</em></span>`;
  const lim = r.limiter ? `<span class="fw-chip fw-chip--${r.limiter.kind}">Omejuje: ${esc(r.limiter.text)}</span>` : '';
  const alertsNote = !input.alerts ? '<p class="fw-note">Lokalna opozorila trenutno niso na voljo – omejitve temeljijo samo na urni napovedi.</p>' : '';
  const bd = r.bestDay ? `<span class="fw-chip">Najboljši dan: ${esc(dShort(r.bestDay.t))} (${r.bestDay.score})</span>` : '';
  if (!r.anyData) { el.innerHTML = `${toggle}<p class="verif-msg">${esc(r.summary)}</p>`; bind(el); return; }
  el.innerHTML = `
    ${toggle}
    <div class="fw-hero"><span class="fw-hero__score" style="color:${r.level.color}">${r.headline}<span class="fw-hero__of">/100</span></span>
      <span class="fw-hero__label">${esc(r.level.label)}</span>
      ${r.current?.score != null ? `<span class="fw-hero__now">zdaj ${r.current.score}/100</span>` : ''}</div>
    <div class="bbq-bar"><div class="bbq-bar__fill" style="width:${r.headline}%;background:${r.level.color}"></div></div>
    <p class="fw-summary">${esc(r.summary)}</p>
    <div class="fw-chips">${lim}${wet}${bd}</div>
    ${alertsNote}
    <details class="fw-details"><summary>Urno (72 h) in naslednjih 7 dni</summary>
      ${strip(r)}
      <ul class="fw-days">${dayRows(combined)}</ul>
      <p class="fw-legend">★ = dobre vremenske razmere (≥ ${FW.windowMinScore}, brez kritične omejitve) in po izročilu ugodna Luna za sečnjo kurjave. Luna vremenske ocene ne spreminja in ne preglasi opozoril.</p>
    </details>
    <details class="fw-details"><summary>Lunin koledar (ljudsko izročilo) · 30 dni</summary>${moonSection(cur, cal)}</details>
    <p class="fw-note"><strong>Samo vreme:</strong> indeks ocenjuje izključno vremenske pogoje (uteži so nastavljive hevristične vrednosti, ne znanstveno potrjen model) in ne zagotavlja varnosti pri uporabi motorne žage, podiranju dreves ali drugih gozdarskih opravilih.</p>`;
  bind(el);
}

function bind(el) {
  el.querySelectorAll('[data-fw-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.fwMode; render(); }));
}

export async function initFirewood({ force = false } = {}) {
  const el = document.getElementById('firewood-content');
  if (!el) return;
  try {
    input = await loadFirewoodInput({ force });
    render();
  } catch (err) {
    el.innerHTML = `<p class="verif-msg">Indeksa ni mogoče izračunati (${esc(err.message)}). To ne pomeni, da so pogoji dobri.</p>`;
  }
}
