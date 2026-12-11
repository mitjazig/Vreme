/** Zavihek »Oljkarstvo« (9C-1). */
import { AGRO } from './agro-config.js';
import * as O from './agro-olive.js';
import { localHour } from './alerts-engine.js';
import { frostNights } from './agro-frost.js';
import { cropNeed } from './agro-irrigation.js';
import { addDays, waterBalance, sumPeriod, dryStreak } from './agro-water.js';
import { nb } from './klima-config.js';

const ok = (v) => v != null && Number.isFinite(v);
const f1 = (v) => (ok(v) ? v.toFixed(1).replace('.', ',') : '–');
const f0 = (v) => (ok(v) ? String(Math.round(v)) : '–');
const sgn = (v) => (ok(v) ? `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}` : '–');
const day = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', month: 'numeric' });
const short = (k) => `${Number(k.slice(8))}. ${Number(k.slice(5, 7))}.`;
const src = (k) => `<span class="agro-src agro-src--${AGRO.sources[k].cls}">${AGRO.sources[k].label}</span>`;
const card = (title, icon, body, srcHtml) => `<section class="card agro-card"><div class="card__head"><span class="card__icon" aria-hidden="true">${icon}</span><div><h3 class="card__title">${title}</h3><p class="card__desc">${srcHtml}</p></div></div><div class="agro-body">${nb(body)}</div></section>`;
const link = (url, text) => `<a class="inline-link" href="${url}" target="_blank" rel="noopener">${text}</a>`;

const STATE = { below: ['agro-neg', 'pod mejo'], near: ['agro-near', 'blizu meje'], above: ['', 'nad mejo'] };

function frostCard(d) {
  const nights = frostNights(d.hourlyModels, d.now);
  const rows = nights.map((n) => {
    const label = `${short(n.key)}–${short(addDays(n.key, 1))}`;
    if (n.status !== 'ok') return `<tr><th scope="row">${label}</th><td colspan="4" class="muted">ni ocene</td></tr>`;
    const cells = O.OLIVE_FROST.map((s) => { const [cls, text] = STATE[O.frostState(n.tmin, s.limit)]; return `<td class="${cls}">${text}</td>`; }).join('');
    return `<tr><th scope="row">${label}</th><td><strong>${f1(n.tmin)} °C</strong></td>${cells}</tr>`;
  }).join('');
  return card('Pozeba oljk', '❄️', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th>Noč</th><th>Najnižja T</th>${O.OLIVE_FROST.map((s) => `<th>${s.label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    <p class="agro-note">Orientacijske meje: ${O.OLIVE_FROST.map((s) => `${s.label.toLowerCase()} ${s.text}`).join(', ')} (${link('https://dlib.si/stream/URN:NBN:SI:DOC-7SD0BPR7/df00a6f3-8693-4f2e-a2ef-8ac51ce8e557/PDF', 'starejši slovenski viri')}); odvisne so od sorte, vlage, starosti in kondicije dreves. »Blizu meje« pomeni največ ${O.FROST_MARGIN} °C nad njo. Napoved je za Rakitovec (547 m), ne za vaš oljčnik: nižje ob morju je praviloma topleje, v mraziščih pa precej hladneje.</p>`, `${src('model')} ${src('calc')}`);
}

function waterCard(d) {
  const need = cropNeed(d.days, d.todayKey, 'olive', null);
  const wb = [30, 90].map((n) => ({ n, w: waterBalance(d.days, d.yesterday, n), p: sumPeriod(d.days, d.yesterday, n, 'p') }));
  const hot = O.hotDays(d.days, addDays(d.yesterday, -29), d.yesterday, AGRO.hotDayTmax);
  const dry = dryStreak(d.days, d.yesterday, 90);
  const rows = wb.map(({ n, w, p }) => `<tr><th scope="row">${n} dni</th><td>${p.enough ? `${f0(p.value)} mm` : '–'}</td><td>${w.enough ? `<strong class="${w.balance < 0 ? 'agro-neg' : 'agro-pos'}">${sgn(w.balance)} mm</strong>` : '<span class="muted">premalo podatkov</span>'}</td></tr>`).join('');
  const etc = need.status === 'ok'
    ? `Potencialna poraba vode oljke v zadnjih 7 dneh: <strong>${[...new Set([f0(need.past7.etc.lo), f0(need.past7.etc.hi)])].join('–')} mm</strong> ob ${f0(need.past7.p)} mm padavin.`
    : 'Za porabo vode oljke ni dovolj podatkov.';
  return card('Voda in vročina', '💧', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>Padavine</th><th>Padavine − ET₀</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="agro-line">${etc}</p>
    <p class="agro-line">Vroči dnevi (≥ ${AGRO.hotDayTmax} °C) v zadnjih 30 dneh: <strong>${hot.have >= 24 ? hot.count : '–'}</strong> · trenutno brez dežja: <strong>${dry.endedByMissing && dry.current === 0 ? '–' : `${dry.current} dni`}</strong></p>
    <p class="agro-note">Klimatska primerjava, ne meritev vode v tleh in ne priporočilo za namakanje (ETc = Kc · ET₀, FAO-56).</p>`, `${src('calc')} ${src('station')} ${src('reanalysis')}`);
}

function flyCard(d, hours) {
  const active = O.flyActiveHours(hours, d.todayKey);
  const past = O.hotDays(d.days, addDays(d.yesterday, -13), d.yesterday);
  const next = O.hotDays(d.days, d.todayKey, addDays(d.todayKey, 6));
  const rows = active.map((a) => `<tr><th scope="row">${day(a.key)}</th><td>${a.hours == null ? '<span class="muted">ni ocene</span>' : `${a.hours} h`}</td></tr>`).join('');
  return card('Oljčna muha: vremenske razmere', '🪰', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th></th><th>Ure med ${O.FLY.activeMin} in ${O.FLY.activeMax} °C</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="agro-line">Dnevi z vsaj ${O.FLY.hot} °C (vročina zavira zarod): zadnjih 14 dni <strong>${past.have >= 11 ? past.count : '–'}</strong> · naslednjih 7 dni <strong>${next.have >= 5 ? next.count : '–'}</strong></p>
    <p class="agro-note"><strong>To ni napoved napada.</strong> Odrasle muhe so aktivne približno med ${O.FLY.activeMin} in ${O.FLY.activeMax} °C, ličinke v plodovih pri vročini nad približno ${O.FLY.hot} °C večinoma poginejo (${link('https://ipm.ucanr.edu/home-and-landscape/olive-fruit-fly/', 'UC IPM')}). Ali je muha v oljčniku, pokažejo samo vabe in pregled plodov; spremljajte obvestila kmetijske svetovalne službe. Nasvetov za škropljenje ne dajemo.</p>`, `${src('model')} ${src('calc')}`);
}

function taskCard(d, hours) {
  const text = (w) => (w.status === 'ok' ? `<strong>${localHour(w.from)}–${localHour(w.to)} h</strong>` : w.status === 'none' ? 'ni primernega okna' : w.status === 'past' ? '<span class="muted">dan je mimo</span>' : '<span class="muted">ni ocene</span>');
  const per = O.TASKS.map((t) => ({ t, w: O.taskWindows(hours, d.now, t) }));
  const rows = per[0].w.map((x, i) => `<tr><th scope="row">${day(x.key)}</th>${per.map((p) => `<td>${text(p.w[i])}</td>`).join('')}</tr>`).join('');
  return card('Okna za opravila', '🧺', `<table class="agro-tbl agro-tbl--wide"><thead><tr><th></th>${O.TASKS.map((t) => `<th>${t.label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    <p class="agro-note">Najdaljše primerno okno med ${O.WORK.fromHour}. in ${O.WORK.toHour}. uro, vsaj ${O.WORK.minHours} ure. Pravila portala: ${O.TASKS.map((t) => `<strong>${t.label.toLowerCase()}</strong> ${t.text}`).join('; ')}. Ne upoštevajo zrelosti plodov, razmočenosti tal ali varnosti na strmem terenu.</p>`, `${src('model')} ${src('calc')}`);
}

export function oliveHtml(d) {
  if (!d.hourlyModels) {
    return `<p class="verif-msg">Urne napovedi ni na voljo, zato pozebe, razmer za muho in oken za opravila ni mogoče oceniti. To ne pomeni, da nevarnosti ni.</p>${waterCard(d)}`;
  }
  const hours = O.hourlyMedian(d.hourlyModels);
  return `${frostCard(d)}${taskCard(d, hours)}<div class="agro-grid">${waterCard(d)}${flyCard(d, hours)}</div>`;
}
