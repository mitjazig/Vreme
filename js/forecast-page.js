import { initPwaUpdates } from './pwa-update.js';
import { initContrast } from './contrast.js';
import { getFireDanger, loadAlerts } from './alerts-data.js';
import { renderDetailAlerts } from './alerts-ui.js';
import { lazyInitCombined } from './combined-ui.js';
import { fetchForecast, fetchHourlyForecast, fetchSeaTemp, wmoIcon, wmoLabel, fetchAirQuality, calcTides, fetchLocationForecast, reverseGeocode, fetchWarnings, fetchWindyWaves, fetchWindForecast, fetchModelComparison, fetchFreezingLevel, fetchSnowForecast, fetchMeteogramEnsemble } from './forecast.js';
import { moonPhase, STATION_LAT, STATION_LON } from './astro.js';
import { initNotifications, notifyWarnings } from './notifications.js';
import { saveWeatherContext } from './weather-context.js';
import { CHART } from './chart-theme.js';
import './site-nav.js';

let meteogramChart = null;

const $ = (sel) => document.querySelector(sel);

function setStatus(msg, isError = false) {
  const el = $('#status');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('status--error', isError);
}


function renderForecast(days) {
  const el = $('#forecast-days');
  if (!el) return;
  if (!days?.length) { el.innerHTML = '<p class="forecast-loading">Napoved ni na voljo.</p>'; return; }

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  el.innerHTML = days.map((d, i) => {
    const label = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : `${DAY_SL[d.date.getDay()]} ${d.date.getDate()}.`;
    const hasRain = d.rain != null && d.rain > 0.1;
    const rainProb = d.rainProb != null ? `${d.rainProb}%` : '';
    return `<div class="forecast-day">
      <span class="forecast-day__lbl">${label}</span>
      <span class="forecast-day__icon" title="${wmoLabel(d.code)}">${wmoIcon(d.code)}</span>
      <span class="forecast-day__temps">
        <span class="forecast-day__max">${d.max != null ? Math.round(d.max) + '°' : '—'}</span>
        <span class="forecast-day__min">${d.min != null ? Math.round(d.min) + '°' : '—'}</span>
      </span>
      ${hasRain
        ? `<span class="forecast-day__rain">${d.rain.toFixed(1)} mm${rainProb ? `<br><span class="forecast-day__prob">${rainProb}</span>` : ''}</span>`
        : `<span class="forecast-day__rain forecast-day__rain--none">·</span>`}
    </div>`;
  }).join('');
}

/** —— Primerjava ECMWF / ICON / GFS —— */
function renderModelComparison(data, error) {
  const el = document.getElementById('models-content');
  if (!el) return;
  if (!data?.days?.length) {
    el.innerHTML = `<p class="forecast-loading">Primerjava modelov ni na voljo.${error?.message ? ` (${error.message})` : ''}</p>`;
    return;
  }

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  const { days, models } = data;

  const header = `<div class="model-row model-row--head">
    <span class="model-row__day">Dan</span>
    ${models.map((m) => `<span class="model-row__col" title="${m.name}">${m.short}</span>`).join('')}
  </div>`;

  const rows = days.map((d, i) => {
    const label = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : `${DAY_SL[d.date.getDay()]} ${d.date.getDate()}.`;
    const cells = models.map((m) => {
      const v = d.models[m.id];
      if (!v) return `<span class="model-row__col model-row__col--empty">—</span>`;
      const rain = (v.rain ?? 0) > 0.1 ? `<span class="model-cell__rain">${v.rain.toFixed(0)} mm</span>` : '';
      return `<span class="model-row__col">
        <span class="model-cell__icon" title="${wmoLabel(v.code)}">${wmoIcon(v.code)}</span>
        <span class="model-cell__temps"><b>${v.max != null ? Math.round(v.max) + '°' : '—'}</b><span>${v.min != null ? Math.round(v.min) + '°' : ''}</span></span>
        ${rain}
      </span>`;
    }).join('');
    return `<div class="model-row"><span class="model-row__day">${label}</span>${cells}</div>`;
  }).join('');

  el.innerHTML = `${header}${rows}
    <p class="tide-note">Kaj gledati: ECMWF je pogosto najbolj zanesljiv za Evropo, ICON za kratki rok, GFS za grobo usmeritev. Razlike med modeli kažejo negotovost. Za pas 10–90 % glej <a class="inline-link" href="#sec-meteogram">meteogram</a>. · Open-Meteo</p>`;
}

/** —— Meteogram-lite (ECMWF ENS) —— */
function renderMeteogram(data, error) {
  const note = document.getElementById('meteogram-content');
  const daysEl = document.getElementById('meteogram-days');
  const sub = document.getElementById('meteogram-sub');
  const canvas = document.getElementById('chart-meteogram');
  if (!note || !canvas) return;

  if (!data?.points?.length) {
    if (meteogramChart) { meteogramChart.destroy(); meteogramChart = null; }
    if (daysEl) { daysEl.hidden = true; daysEl.innerHTML = ''; }
    note.innerHTML = `<p class="forecast-loading">Meteogram trenutno ni na voljo.${error?.message ? '' : ''}</p>`;
    return;
  }

  if (sub) {
    sub.textContent = `${data.model} · ${data.members} članov · 7 dni`;
  }

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  if (daysEl && data.daily?.length) {
    daysEl.hidden = false;
    daysEl.innerHTML = data.daily.map((d, i) => {
      const label = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : `${DAY_SL[d.date.getDay()]} ${d.date.getDate()}.`;
      const rain = d.rainMedian >= 0.2
        ? `${d.rainMedian < 10 ? d.rainMedian.toFixed(1) : Math.round(d.rainMedian)} mm`
        : 'suho';
      const spread = (d.tMaxP90 - d.tMinP10);
      const spreadCls = spread >= 8 ? 'is-wide' : '';
      return `<div class="meteogram-day ${spreadCls}">
        <span class="meteogram-day__lbl">${label}</span>
        <span class="meteogram-day__t">${Math.round(d.tMin)}–${Math.round(d.tMax)}°</span>
        <span class="meteogram-day__band" title="Pas 10–90 %">${Math.round(d.tMinP10)}…${Math.round(d.tMaxP90)}°</span>
        <span class="meteogram-day__rain">${rain}</span>
      </div>`;
    }).join('');
  }

  const labels = data.points.map((p) => {
    const day = p.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', timeZone: 'Europe/Ljubljana' });
    const hm = p.time.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Ljubljana' });
    return `${day} ${hm}`;
  });

  if (meteogramChart) { meteogramChart.destroy(); meteogramChart = null; }

  const highContrast = document.documentElement.dataset.contrast === 'high';
  const band = highContrast ? 'rgba(3, 105, 161, 0.18)' : 'rgba(56, 189, 248, 0.18)';
  const line = highContrast ? '#0369a1' : CHART.cold;
  const rain = highContrast ? 'rgba(4, 120, 87, 0.55)' : 'rgba(52, 211, 153, 0.45)';
  const grid = highContrast ? 'rgba(15, 23, 42, 0.08)' : CHART.grid;
  const text = highContrast ? '#334155' : CHART.text;

  meteogramChart = new Chart(canvas, {
    data: {
      labels,
      datasets: [
        {
          type: 'line',
          label: 'T 90 %',
          data: data.points.map((p) => p.tempP90),
          borderWidth: 0,
          pointRadius: 0,
          fill: false,
          yAxisID: 'yTemp',
          order: 3,
        },
        {
          type: 'line',
          label: 'Pas 10–90 %',
          data: data.points.map((p) => p.tempP10),
          borderWidth: 0,
          pointRadius: 0,
          fill: '-1',
          backgroundColor: band,
          yAxisID: 'yTemp',
          order: 2,
        },
        {
          type: 'line',
          label: 'T mediana',
          data: data.points.map((p) => p.tempMedian),
          borderColor: line,
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.3,
          yAxisID: 'yTemp',
          order: 1,
        },
        {
          type: 'bar',
          label: 'Dež mediana',
          data: data.points.map((p) => p.rainMedian),
          backgroundColor: rain,
          borderWidth: 0,
          yAxisID: 'yRain',
          order: 4,
          barPercentage: 0.85,
          categoryPercentage: 0.9,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          labels: {
            color: text,
            boxWidth: 10,
            boxHeight: 10,
            padding: 12,
            filter: (item) => item.text !== 'T 90 %',
          },
        },
        tooltip: {
          callbacks: {
            afterBody(items) {
              const i = items[0]?.dataIndex;
              const p = data.points[i];
              if (!p) return '';
              return [
                `Pas: ${p.tempP10.toFixed(1)}–${p.tempP90.toFixed(1)} °C`,
                p.rainP90 > 0.05 ? `Dež 90 %: ${p.rainP90.toFixed(1)} mm / 3h` : '',
              ].filter(Boolean);
            },
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: text,
            font: { size: 9 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 8,
            callback(val, i) {
              const p = data.points[i];
              if (!p) return '';
              if (i === 0 || (data.points[i - 1] && p.time.getDate() !== data.points[i - 1].time.getDate())) {
                return p.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', timeZone: 'Europe/Ljubljana' });
              }
              return '';
            },
          },
          grid: { color: grid },
        },
        yTemp: {
          position: 'left',
          ticks: { color: text, font: { size: 10 }, callback: (v) => `${v}°` },
          grid: { color: grid },
          title: { display: true, text: '°C', color: text, font: { size: 10 } },
        },
        yRain: {
          position: 'right',
          min: 0,
          suggestedMax: Math.max(2, ...data.points.map((p) => p.rainP90 || p.rainMedian || 0)) * 1.2,
          ticks: { color: text, font: { size: 10 }, callback: (v) => `${v}` },
          grid: { drawOnChartArea: false },
          title: { display: true, text: 'mm / 3h', color: text, font: { size: 10 } },
        },
      },
    },
  });

  note.innerHTML = `<p class="tide-note">Črta = mediana ansambla, senčen pas = 10–90 % članov (širši pas = večja negotovost). Stolpci = mediana padavin na 3 h. Ni uradna napoved ARSO · Open-Meteo Ensemble</p>`;
}

function renderHourly(hours) {
  const el = $('#forecast-hourly');
  if (!el) return;
  if (!hours?.length) { el.innerHTML = '<p class="forecast-loading">Urna napoved ni na voljo.</p>'; return; }

  el.innerHTML = `<div class="hourly-scroll">${hours.map((h) => {
    const timeStr = h.time.toLocaleTimeString('sl-SI', {
      timeZone: 'Europe/Ljubljana',
      hour: '2-digit', minute: '2-digit',
    });
    const dayStr = h.time.toLocaleDateString('sl-SI', {
      timeZone: 'Europe/Ljubljana',
      weekday: 'short', day: 'numeric',
    });
    const isNewDay = h.isNewDay;
    const windSpd  = h.wind != null ? Math.round(h.wind) : null;
    const gustSpd  = h.gust != null ? Math.round(h.gust) : null;
    const windRot  = h.windDir ?? 0;
    const windStr  = windSpd != null
      ? `<span class="hourly-item__wind">
           <svg class="wind-arrow" viewBox="0 0 24 24" width="12" height="12"
             style="transform:rotate(${windRot + 180}deg)" aria-hidden="true">
             <path d="M12 2l4 10H8z" fill="currentColor"/>
           </svg>
           ${windSpd}${gustSpd && gustSpd - windSpd >= 5 ? `<span class="hourly-item__gust"> (${gustSpd})</span>` : ''} km/h
         </span>`
      : '';
    return `${isNewDay ? `<div class="hourly-day-sep">${dayStr}</div>` : ''}
    <div class="hourly-item">
      <span class="hourly-item__time">${timeStr}</span>
      <span class="hourly-item__icon" title="${wmoLabel(h.code)}">${wmoIcon(h.code)}</span>
      <span class="hourly-item__temp">${h.temp != null ? Math.round(h.temp) + '°' : '—'}</span>
      ${h.precip > 0
        ? `<span class="hourly-item__rain">${h.precip.toFixed(1)}<span class="hourly-item__unit">mm</span></span>`
        : `<span class="hourly-item__rain hourly-item__rain--none">·</span>`}
      ${h.precipProb != null
        ? `<span class="hourly-item__prob">${h.precipProb}%</span>`
        : ''}
      ${windStr}
    </div>`;
  }).join('')}</div>`;
}

/** —— Temperatura morja —— */
function renderSeaTemp(sea) {
  const el = $('#sea-content');
  if (!el) return;
  if (!sea || sea.current == null) {
    el.innerHTML = '<p class="forecast-loading">Podatki o temperaturi morja niso na voljo.</p>';
    return;
  }

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  const days = sea.daily ?? [];

  el.innerHTML = `
    <div class="sea-current">
      <span class="sea-current__val">${sea.current.toFixed(1)}°C</span>
      <span class="sea-current__lbl">trenutno</span>
    </div>
    <div class="sea-week">
      ${days.map((d, i) => {
        const label = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : DAY_SL[d.date.getDay()];
        return `<div class="sea-day">
          <span class="sea-day__lbl">${label}</span>
          <span class="sea-day__val">${d.max != null ? d.max.toFixed(1) + '°' : '—'}</span>
        </div>`;
      }).join('')}
    </div>`;
}

/** —— Lunina faza (pill za vgraditev) —— */
function renderMoonPill() {
  const m = moonPhase();
  const fmtDate = (d) => d.toLocaleDateString('sl-SI', {
    timeZone: 'Europe/Ljubljana', day: 'numeric', month: 'short',
  });

  const effect = m.tideEffect === 'spring'
    ? '<span class="moon-tide moon-tide--spring">☊ Pomladna plima</span>'
    : m.tideEffect === 'neap'
    ? '<span class="moon-tide moon-tide--neap">☋ Mrtvina</span>'
    : '';

  const nextEvent = m.daysToFull <= m.daysToNew
    ? `Polna luna: ${fmtDate(m.nextFull)}`
    : `Mlaj: ${fmtDate(m.nextNew)}`;

  return `<div class="moon-forecast-pill">
    <span class="moon-forecast-pill__icon">${m.emoji}</span>
    <div class="moon-forecast-pill__body">
      <span class="moon-forecast-pill__name">${m.name} · ${m.illum}%</span>
      <span class="moon-forecast-pill__next">${nextEvent} ${effect}</span>
    </div>
  </div>`;
}

/** —— Plima / oseka —— */
function renderTides() {
  const el = document.getElementById('tide-content');
  if (!el) return;

  const now = new Date();
  // Round down to hour start for consistent display
  const fromMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours()).getTime();
  const { points, extrema } = calcTides(fromMs, 36);

  const fmtTime = (d) => d.toLocaleTimeString('sl-SI', {
    timeZone: 'Europe/Ljubljana', hour: '2-digit', minute: '2-digit',
  });
  const fmtDay = (d) => d.toLocaleDateString('sl-SI', {
    timeZone: 'Europe/Ljubljana', weekday: 'short', day: 'numeric',
  });

  // SVG mini chart
  const W = 320, H = 80, PAD = 4;
  const levels = points.map((p) => p.level);
  const lMin = Math.min(...levels);
  const lMax = Math.max(...levels);
  const xScale = (W - PAD * 2) / (points.length - 1);
  const yScale = (H - PAD * 2) / (lMax - lMin || 1);
  const toX = (i) => PAD + i * xScale;
  const toY = (v) => H - PAD - (v - lMin) * yScale;

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.level).toFixed(1)}`).join(' ');
  const fillD = `${pathD} L${toX(points.length - 1).toFixed(1)},${H} L${PAD},${H} Z`;

  // Now marker
  const nowIdx = points.findIndex((p) => p.time >= now);
  const nowX = nowIdx >= 0 ? toX(nowIdx) : toX(0);
  const nowY = nowIdx >= 0 ? toY(points[nowIdx].level) : H / 2;

  // Next 6 extrema
  const upcoming = extrema.filter((e) => e.time >= now).slice(0, 6);

  const tideLabel = (e) => e.type === 'high' ? 'Visoka voda' : 'Nizka voda';
  const tideIcon = (e) => e.type === 'high' ? '🌊' : '🏖️';

  el.innerHTML = `
    <div class="tide-chart-wrap">
      <svg class="tide-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="tideGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.04"/>
          </linearGradient>
        </defs>
        <path d="${fillD}" fill="url(#tideGrad)"/>
        <path d="${pathD}" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>
        <line x1="${nowX.toFixed(1)}" y1="${PAD}" x2="${nowX.toFixed(1)}" y2="${H - PAD}" stroke="rgba(248,250,252,0.5)" stroke-width="1" stroke-dasharray="3,3"/>
        <circle cx="${nowX.toFixed(1)}" cy="${nowY.toFixed(1)}" r="3.5" fill="#38bdf8" stroke="#fff" stroke-width="1.5"/>
      </svg>
      <div class="tide-axis">
        <span>${(lMax + 0.26).toFixed(2)} m</span>
        <span>${((lMin + lMax) / 2 + 0.26).toFixed(2)} m</span>
        <span>${(lMin + 0.26).toFixed(2)} m</span>
      </div>
    </div>
    <div class="tide-extrema">
      ${upcoming.map((e) => {
        const isToday = e.time.toLocaleDateString('sl-SI', { timeZone: 'Europe/Ljubljana' }) === now.toLocaleDateString('sl-SI', { timeZone: 'Europe/Ljubljana' });
        return `<div class="tide-event tide-event--${e.type}">
          <span class="tide-event__icon">${tideIcon(e)}</span>
          <div class="tide-event__info">
            <span class="tide-event__label">${tideLabel(e)}</span>
            <span class="tide-event__time">${isToday ? '' : fmtDay(e.time) + ' '}${fmtTime(e.time)}</span>
          </div>
          <span class="tide-event__level">${(e.level + 0.26).toFixed(2)} m</span>
        </div>`;
      }).join('')}
    </div>
    <p class="tide-note">* Višine so relativne glede na povprečno gladino morja (MSL). Harmonični model – orientacijska vrednost.</p>
    ${renderMoonPill()}`;

}

/** —— Kakovost zraka —— */
function renderAirQuality(aq) {
  const el = document.getElementById('aq-content');
  if (!el) return;
  if (!aq || aq.aqi == null) {
    el.innerHTML = '<p class="forecast-loading">Podatki o kakovosti zraka niso na voljo.</p>';
    return;
  }

  const aqi = Math.round(aq.aqi);
  let label, cls;
  if (aqi <= 20)       { label = 'Dobra';           cls = 'aqi--good'; }
  else if (aqi <= 40)  { label = 'Sprejemljiva';    cls = 'aqi--fair'; }
  else if (aqi <= 60)  { label = 'Zmerna';          cls = 'aqi--moderate'; }
  else if (aqi <= 80)  { label = 'Slaba';           cls = 'aqi--poor'; }
  else if (aqi <= 100) { label = 'Zelo slaba';      cls = 'aqi--verypoor'; }
  else                 { label = 'Izredno slaba';   cls = 'aqi--hazardous'; }

  const pct = Math.min(100, aqi);
  const pollutants = [
    { lbl: 'PM10',  val: aq.pm10,  unit: 'μg/m³', limit: 40 },
    { lbl: 'PM2.5', val: aq.pm25,  unit: 'μg/m³', limit: 25 },
    { lbl: 'NO₂',   val: aq.no2,   unit: 'μg/m³', limit: 40 },
    { lbl: 'O₃',    val: aq.ozone, unit: 'μg/m³', limit: 100 },
  ].filter((p) => p.val != null);

  el.innerHTML = `
    <div class="aq-hero ${cls}">
      <div class="aq-aqi">
        <span class="aq-aqi__val">${aqi}</span>
        <span class="aq-aqi__lbl">EU AQI</span>
      </div>
      <div class="aq-bar-wrap">
        <div class="aq-bar">
          <div class="aq-bar__fill ${cls}" style="width:${pct}%"></div>
          <div class="aq-bar__marker" style="left:${pct}%"></div>
        </div>
        <span class="aq-label ${cls}">${label}</span>
      </div>
    </div>
    <div class="aq-pollutants">
      ${pollutants.map((p) => {
        const pct2 = Math.min(100, (p.val / (p.limit * 2)) * 100);
        const over = p.val > p.limit;
        return `<div class="aq-poll">
          <span class="aq-poll__lbl">${p.lbl}</span>
          <div class="aq-poll__bar"><div class="aq-poll__fill ${over ? 'aq-poll__fill--over' : ''}" style="width:${pct2.toFixed(0)}%"></div></div>
          <span class="aq-poll__val ${over ? 'aq-poll__val--over' : ''}">${p.val.toFixed(1)} ${p.unit}</span>
        </div>`;
      }).join('')}
    </div>
    <p class="tide-note">Vir: Open-Meteo Air Quality API · ${new Date().toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })}</p>`;
}

/** —— Požarna nevarnost (FWI) —— */
function fwiInfo(fwi) {
  if (fwi == null) return { label: '—',          cls: '',              bar: 0   };
  if (fwi <  5.4)  return { label: 'Nizka',       cls: 'fwi--low',      bar: Math.min(fwi / 5.4 * 20, 20) };
  if (fwi < 11.2)  return { label: 'Zmerna',      cls: 'fwi--moderate', bar: 20 + (fwi - 5.4)  / 5.8  * 20 };
  if (fwi < 21.3)  return { label: 'Visoka',      cls: 'fwi--high',     bar: 40 + (fwi - 11.2) / 10.1 * 20 };
  if (fwi < 38.0)  return { label: 'Zelo visoka', cls: 'fwi--veryhigh', bar: 60 + (fwi - 21.3) / 16.7 * 20 };
  return              { label: 'Ekstremna',        cls: 'fwi--extreme',  bar: Math.min(80 + (fwi - 38) / 20 * 20, 100) };
}

/** Gasilski povzetek iz ISI (širjenje) + FWI/BUI (težavnost) + veter/RH */
function fireBrief(day) {
  if (!day || day.fwi == null) return null;
  const isi = day.isi ?? 0;
  const fwi = day.fwi ?? 0;
  const wind = day.wind ?? 0;
  const rh = day.rh ?? 50;

  let spread;
  if (isi < 2)       spread = { label: 'Počasno širjenje',  cls: 'fwi-brief--ok' };
  else if (isi < 5)  spread = { label: 'Zmerno širjenje',   cls: 'fwi-brief--warn' };
  else if (isi < 10) spread = { label: 'Hitro širjenje',    cls: 'fwi-brief--hot' };
  else               spread = { label: 'Zelo hitro širjenje', cls: 'fwi-brief--ext' };

  let control;
  if (fwi < 11.2)     control = { label: 'Lažje gašenje',     cls: 'fwi-brief--ok' };
  else if (fwi < 21.3) control = { label: 'Zahtevnejše gašenje', cls: 'fwi-brief--warn' };
  else if (fwi < 38)  control = { label: 'Težko gašenje',     cls: 'fwi-brief--hot' };
  else                control = { label: 'Zelo težko gašenje', cls: 'fwi-brief--ext' };

  const notes = [];
  if (wind >= 25 && rh <= 35) {
    notes.push('Kras: močan veter + nizka vlažnost — hitro sušenje goriva');
  } else if (wind >= 40) {
    notes.push('Močni sunki — nevarnost preskokov in hitrega širjenja');
  } else if (rh <= 30) {
    notes.push('Zelo suha zračna vlaga — drobno gorivo hitro vnetljivo');
  }
  if ((day.dc ?? 0) >= 300) notes.push('Visok DC — globlja suša, težje gasiti tleče žarišče');
  if ((day.ffmc ?? 0) >= 90) notes.push('Visok FFMC — površinsko gorivo zelo suho');

  return { spread, control, notes, isi, wind, rh };
}

function renderFireDanger(days, error) {
  const el = document.getElementById('fire-content');
  if (!el) return;
  const errMsg = error?.message ? ` (${error.message})` : '';
  if (!days?.length) {
    el.innerHTML = `<p class="forecast-loading">Podatki o požarni nevarnosti niso na voljo.${errMsg}</p>`;
    return;
  }

  if (days.every((d) => d.fwi == null)) {
    el.innerHTML = `<p class="forecast-loading">Izračun FWI ni uspel.${errMsg}</p>`;
    return;
  }

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  const today = days[0];
  const info = fwiInfo(today.fwi);
  const brief = fireBrief(today);

  const comps = [
    { key: 'FFMC', val: today.ffmc, tip: 'Drobno gorivo' },
    { key: 'DMC',  val: today.dmc,  tip: 'Srednje gorivo' },
    { key: 'DC',   val: today.dc,   tip: 'Grobo / suša' },
    { key: 'ISI',  val: today.isi,  tip: 'Začetno širjenje' },
    { key: 'BUI',  val: today.bui,  tip: 'Razpoložljivo gorivo' },
  ];

  el.innerHTML = `
    <div class="fwi-hero ${info.cls}">
      <div class="fwi-hero__val">${today.fwi != null ? today.fwi.toFixed(1) : '—'}</div>
      <div class="fwi-hero__body">
        <span class="fwi-hero__label">FWI — ${info.label}</span>
        <div class="fwi-bar-wrap">
          <div class="fwi-bar">
            <div class="fwi-bar__track">
              <span class="fwi-bar__seg fwi-bar__seg--low"></span>
              <span class="fwi-bar__seg fwi-bar__seg--moderate"></span>
              <span class="fwi-bar__seg fwi-bar__seg--high"></span>
              <span class="fwi-bar__seg fwi-bar__seg--veryhigh"></span>
              <span class="fwi-bar__seg fwi-bar__seg--extreme"></span>
            </div>
            <div class="fwi-bar__marker" style="left:${info.bar.toFixed(1)}%"></div>
          </div>
          <div class="fwi-bar__labels"><span>Nizka</span><span>Zmerna</span><span>Visoka</span><span>Zelo vis.</span><span>Ekstremna</span></div>
        </div>
      </div>
    </div>
    ${brief ? `
    <div class="fwi-brief">
      <div class="fwi-brief__row">
        <span class="fwi-brief__pill ${brief.spread.cls}">🔥 ${brief.spread.label}</span>
        <span class="fwi-brief__pill ${brief.control.cls}">🧯 ${brief.control.label}</span>
      </div>
      <p class="fwi-brief__meta">ISI ${brief.isi?.toFixed?.(1) ?? '—'} · veter ${brief.wind != null ? Math.round(brief.wind) + ' km/h' : '—'} · RH ${brief.rh != null ? Math.round(brief.rh) + '%' : '—'} · poldne</p>
      ${brief.notes.length ? `<ul class="fwi-brief__notes">${brief.notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
    </div>` : ''}
    <div class="fwi-comps">
      ${comps.map((c) => `
        <div class="fwi-comp" title="${c.tip}">
          <span class="fwi-comp__k">${c.key}</span>
          <span class="fwi-comp__v">${c.val != null ? (c.val >= 100 ? c.val.toFixed(0) : c.val.toFixed(1)) : '—'}</span>
          <span class="fwi-comp__t">${c.tip}</span>
        </div>`).join('')}
    </div>
    <div class="fwi-week">
      ${days.map((d, i) => {
        const inf = fwiInfo(d.fwi);
        const lbl = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : DAY_SL[d.date.getDay()];
        return `<div class="fwi-day ${inf.cls}">
          <span class="fwi-day__lbl">${lbl}</span>
          <span class="fwi-day__val">${d.fwi != null ? d.fwi.toFixed(0) : '—'}</span>
          <span class="fwi-day__tag">${inf.label}</span>
        </div>`;
      }).join('')}
    </div>
    <p class="tide-note">Canadian FWI · lokalni izračun (Open-Meteo) · Rakitovec</p>`;
}

/** —— Napoved za mojo lokacijo —— */
function renderLocationForecast(data, locationName, lat, lon) {
  const el = document.getElementById('loc-content');
  if (!el) return;

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  const { current, daily } = data;
  const locLabel = locationName ?? `${lat.toFixed(3)}°N, ${lon.toFixed(3)}°E`;

  el.innerHTML = `
    <div class="loc-header">
      <span class="loc-header__pin">📍</span>
      <span class="loc-header__name">${locLabel}</span>
    </div>
    <div class="loc-current">
      <span class="loc-current__icon" title="${wmoLabel(current.code)}">${wmoIcon(current.code)}</span>
      <span class="loc-current__temp">${current.temp != null ? Math.round(current.temp) + '°C' : '—'}</span>
      <span class="loc-current__sub">${wmoLabel(current.code)}${current.humidity != null ? ' · ' + Math.round(current.humidity) + '% vl.' : ''}${current.wind != null ? ' · 💨 ' + current.wind.toFixed(0) + ' km/h' : ''}</span>
    </div>
    <div class="loc-days">
      ${daily.map((d, i) => {
        const lbl = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : `${DAY_SL[d.date.getDay()]} ${d.date.getDate()}.`;
        const hasRain = d.rain != null && d.rain > 0.1;
        return `<div class="loc-day">
          <span class="loc-day__lbl">${lbl}</span>
          <span class="loc-day__icon">${wmoIcon(d.code)}</span>
          <span class="loc-day__temps"><b>${d.max != null ? Math.round(d.max) + '°' : '—'}</b> <span class="loc-day__min">${d.min != null ? Math.round(d.min) + '°' : ''}</span></span>
          ${hasRain ? `<span class="loc-day__rain">${d.rain.toFixed(1)} mm</span>` : '<span class="loc-day__rain loc-day__rain--none">·</span>'}
        </div>`;
      }).join('')}
    </div>`;
}

async function initLocationForecast() {
  const btn = document.getElementById('loc-btn');
  const el  = document.getElementById('loc-content');
  if (!btn || !el) return;

  btn.addEventListener('click', async () => {
    if (!navigator.geolocation) {
      el.innerHTML = '<p class="forecast-loading">Geolokacija ni podprta v tem brskalniku.</p>';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Pridobivam lokacijo…';
    el.innerHTML = '<p class="forecast-loading">Nalagam…</p>';

    try {
      const pos = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10_000 })
      );
      const { latitude: lat, longitude: lon } = pos.coords;

      const [data, locationName] = await Promise.all([
        fetchLocationForecast(lat, lon),
        reverseGeocode(lat, lon),
      ]);

      renderLocationForecast(data, locationName, lat, lon);
      btn.textContent = '📍 Posodobi lokacijo';
    } catch (err) {
      const msg = err.code === 1 ? 'Dostop do lokacije zavrnjen.'
                : err.code === 2 ? 'Lokacija ni na voljo.'
                : err.code === 3 ? 'Prekoračen čas za pridobitev lokacije.'
                : `Napaka: ${err.message}`;
      el.innerHTML = `<p class="forecast-loading forecast-loading--err">${msg}</p>`;
      btn.textContent = '📍 Napoved za mojo lokacijo';
    } finally {
      btn.disabled = false;
    }
  });
}

/** —— Graf temperature —— */
let tempChart = null;

function renderTempChart(hours) {
  const canvas = document.getElementById('chart-temp');
  if (!canvas || !hours?.length) return;

  const sampled = hours.filter((_, i) => i % 3 === 0);

  if (tempChart) { tempChart.destroy(); tempChart = null; }

  tempChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: sampled.map((h) => h.time.toISOString()),
      datasets: [
        {
          label: 'Temperatura (°C)',
          data: sampled.map((h) => h.temp != null ? +h.temp.toFixed(1) : null),
          borderColor: 'rgba(251,146,60,0.9)',
          backgroundColor: 'rgba(251,146,60,0.1)',
          borderWidth: 2,
          pointRadius: 0,
          fill: true,
          tension: 0.4,
        },
        {
          label: 'Občutek (°C)',
          data: sampled.map((h) => h.feel != null ? +h.feel.toFixed(1) : null),
          borderColor: 'rgba(148,163,184,0.6)',
          backgroundColor: 'rgba(148,163,184,0.05)',
          borderWidth: 1.5,
          borderDash: [4, 3],
          pointRadius: 0,
          fill: false,
          tension: 0.4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          labels: { color: 'rgba(255,255,255,0.55)', font: { size: 11 }, boxWidth: 12, padding: 12 },
        },
        tooltip: {
          backgroundColor: 'rgba(7,15,26,0.92)',
          titleColor: 'rgba(255,255,255,0.7)',
          bodyColor: 'rgba(255,255,255,0.85)',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
        },
      },
      scales: {
        x: {
          ticks: {
            color: 'rgba(255,255,255,0.35)',
            font: { size: 9 },
            maxRotation: 0,
            autoSkip: false,
            callback(val, i) {
              const h = sampled[i];
              if (!h) return '';
              if (i === 0) return h.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric' });
              const prev = sampled[i - 1];
              if (prev && h.time.getDate() !== prev.time.getDate())
                return h.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric' });
              return '';
            },
          },
          grid: { color: 'rgba(255,255,255,0.04)' },
        },
        y: {
          ticks: { color: 'rgba(255,255,255,0.35)', font: { size: 10 },
            callback: (v) => v + '°' },
          grid: { color: 'rgba(255,255,255,0.06)' },
          title: { display: true, text: '°C', color: 'rgba(255,255,255,0.3)', font: { size: 10 } },
        },
      },
    },
  });
}

/** —— Sončni vzhod/zahod po dnevih —— */
function renderSunriseDays(days) {
  const el = document.getElementById('sunrise-days');
  if (!el || !days?.length) return;
  const fmt = (d) => d ? d.toLocaleTimeString('sl-SI', {
    timeZone: 'Europe/Ljubljana', hour: '2-digit', minute: '2-digit',
  }) : '—';
  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  el.innerHTML = days.map((d, i) => {
    if (!d.sunrise || !d.sunset) return '';
    const label = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : `${DAY_SL[d.date.getDay()]} ${d.date.getDate()}.`;
    const diffMs = d.sunset - d.sunrise;
    const h = Math.floor(diffMs / 3_600_000);
    const m = Math.floor((diffMs % 3_600_000) / 60_000);
    return `<div class="sun-day">
      <span class="sun-day__lbl">${label}</span>
      <span class="sun-day__rise">☀️ ${fmt(d.sunrise)}</span>
      <span class="sun-day__set">🌙 ${fmt(d.sunset)}</span>
      <span class="sun-day__len">${h}h ${m}m</span>
    </div>`;
  }).join('');
}

/** —— Valovi (Windy) —— */
let windChart = null;

function renderWindChart(points) {
  const canvas = document.getElementById('chart-wind');
  if (!canvas) return;
  if (!points?.length) return;

  // Vzorči vsake 3 ure za lepši prikaz (168 → 56 točk)
  const sampled = points.filter((_, i) => i % 3 === 0);

  const labels = sampled.map((p) =>
    p.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric' }) + ' ' +
    p.time.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })
  );

  const DIR_LABELS = ['S','SSV','SV','VSV','V','VJV','JV','JJV','J','JJZ','JZ','ZJZ','Z','ZSZ','SZ','SSZ'];

  if (windChart) { windChart.destroy(); windChart = null; }

  windChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Sunki (km/h)',
          data: sampled.map((p) => p.gust != null ? +p.gust.toFixed(1) : null),
          borderColor: 'rgba(251,146,60,0.9)',
          backgroundColor: 'rgba(251,146,60,0.12)',
          borderWidth: 1.5,
          pointRadius: 0,
          fill: true,
          tension: 0.3,
        },
        {
          label: 'Hitrost (km/h)',
          data: sampled.map((p) => p.wind != null ? +p.wind.toFixed(1) : null),
          borderColor: 'rgba(56,189,248,0.9)',
          backgroundColor: 'rgba(56,189,248,0.1)',
          borderWidth: 2,
          pointRadius: 0,
          fill: true,
          tension: 0.3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          labels: { color: 'rgba(255,255,255,0.55)', font: { size: 11 }, boxWidth: 12, padding: 12 },
        },
        tooltip: {
          callbacks: {
            title: (items) => {
              const p = sampled[items[0].dataIndex];
              const dir = p.dir != null ? ' · ' + (DIR_LABELS[Math.round(p.dir / 22.5) % 16] ?? '') : '';
              return items[0].label + dir;
            },
          },
          backgroundColor: 'rgba(7,15,26,0.92)',
          titleColor: 'rgba(255,255,255,0.7)',
          bodyColor: 'rgba(255,255,255,0.85)',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
        },
      },
      scales: {
        x: {
          ticks: {
            color: 'rgba(255,255,255,0.35)',
            font: { size: 9 },
            maxRotation: 0,
            autoSkip: false,
            callback(val, i) {
              const p = sampled[i];
              if (!p) return '';
              if (i === 0) return p.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric' });
              const prev = sampled[i - 1];
              const newDay = prev && p.time.getDate() !== prev.time.getDate();
              if (newDay) return p.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric' });
              return '';
            },
          },
          grid: { color: 'rgba(255,255,255,0.04)' },
        },
        y: {
          ticks: { color: 'rgba(255,255,255,0.35)', font: { size: 10 } },
          grid: { color: 'rgba(255,255,255,0.06)' },
          title: { display: true, text: 'km/h', color: 'rgba(255,255,255,0.3)', font: { size: 10 } },
        },
      },
    },
  });
}

function renderWaves(points) {
  const el = document.getElementById('waves-content');
  if (!el) return;
  if (!points?.length) { el.innerHTML = '<p class="forecast-loading">Ni podatkov.</p>'; return; }

  const DIR_LABELS = ['S','SSV','SV','VSV','V','VJV','JV','JJV','J','JJZ','JZ','ZJZ','Z','ZSZ','SZ','SSZ'];
  function dirLabel(deg) { return DIR_LABELS[Math.round(deg / 22.5) % 16] ?? '—'; }
  function waveColor(h) {
    if (h < 0.1) return '#38bdf8';
    if (h < 0.3) return '#34d399';
    if (h < 0.6) return '#a3e635';
    if (h < 1.0) return '#fbbf24';
    if (h < 2.0) return '#f97316';
    return '#f43f5e';
  }

  // Grupiranje po dnevu
  let lastDate = null;
  const rows = points.map(p => {
    const dateStr = p.time.toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', month: 'numeric' });
    const timeStr = p.time.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' });
    const isNewDay = dateStr !== lastDate;
    if (isNewDay) lastDate = dateStr;
    const h = p.height ?? 0;
    const color = waveColor(h);
    const arrowStyle = p.dir != null ? `transform:rotate(${p.dir}deg);display:inline-block` : 'display:none';
    return `${isNewDay ? `<div class="waves-day-sep">${dateStr}</div>` : ''}
    <div class="waves-row">
      <span class="waves-row__time">${timeStr}</span>
      <span class="waves-row__h" style="color:${color}">${h.toFixed(2)} m</span>
      <span class="waves-row__dir"><span style="${arrowStyle}">↑</span> ${p.dir != null ? dirLabel(p.dir) : '—'}</span>
      <span class="waves-row__per">${p.period != null ? p.period.toFixed(1) + ' s' : '—'}</span>
    </div>`;
  }).join('');

  el.innerHTML = `<div class="waves-list">${rows}</div>`;
}

/** —— Radar zemljevid (Leaflet + RainViewer) —— */
let radarMap = null;
let radarFrames = [];
let radarLayers = [];
let radarIdx = 0;
let radarTimer = null;
let radarPlaying = false;

async function initRadarMap() {
  const mapEl = document.getElementById('radar-map');
  if (!mapEl || typeof L === 'undefined') return;

  // Inicializiraj Leaflet zemljevid centriran na Koper
  radarMap = L.map('radar-map', { zoomControl: true, attributionControl: true }).setView([45.55, 13.9], 7);

  // Temni tile layer (CartoDB Dark Matter)
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '© OpenStreetMap © CARTO',
    subdomains: 'abcd',
    maxZoom: 19,
  }).addTo(radarMap);

  // Marker za postajo
  L.circleMarker([45.5547, 13.7282], {
    radius: 6,
    fillColor: '#38bdf8',
    color: '#fff',
    weight: 2,
    fillOpacity: 1,
  }).bindTooltip('IKOPER43 · Koper', { permanent: false }).addTo(radarMap);

  await loadRadarFrames();
}

async function loadRadarFrames() {
  try {
    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
    const data = await res.json();

    const past = data.radar?.past ?? [];
    const nowcast = data.radar?.nowcast ?? [];
    radarFrames = [...past, ...nowcast];

    // Predobremi tile layerje
    radarLayers = radarFrames.map((frame) =>
      L.tileLayer(`${data.host}${frame.path}/512/{z}/{x}/{y}/4/1_1.png`, {
        opacity: 0.65,
        zIndex: 10,
      })
    );

    if (radarFrames.length) {
      showRadarFrame(radarFrames.length - 1); // zadnji frame
      const upd = document.getElementById('radar-updated');
      if (upd) upd.textContent = `Posodobljeno: ${new Date().toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })}`;
    }
  } catch (e) {
    console.warn('Radar:', e);
  }
}

function showRadarFrame(idx) {
  if (!radarMap || !radarLayers.length) return;
  radarIdx = Math.max(0, Math.min(idx, radarLayers.length - 1));

  // Odstrani vse layerje, dodaj trenutnega
  radarLayers.forEach((l) => { if (radarMap.hasLayer(l)) radarMap.removeLayer(l); });
  radarLayers[radarIdx].addTo(radarMap);

  // Posodobi UI
  const frame = radarFrames[radarIdx];
  const dt = new Date(frame.time * 1000);
  const timeEl = document.getElementById('radar-time');
  if (timeEl) timeEl.textContent = dt.toLocaleTimeString('sl-SI', {
    timeZone: 'Europe/Ljubljana', hour: '2-digit', minute: '2-digit',
  });

  const prog = document.getElementById('radar-progress');
  if (prog) prog.style.width = `${((radarIdx + 1) / radarLayers.length) * 100}%`;

  // Označi nowcast frame
  const isNowcast = radarIdx >= (radarFrames.length - (radarFrames.length - (radarFrames.filter(f => f.time <= Date.now()/1000).length)));
  if (timeEl) timeEl.classList.toggle('radar-time--forecast', frame.time > Date.now() / 1000);
}

function toggleRadarPlay() {
  radarPlaying = !radarPlaying;
  const icon = document.getElementById('radar-play-icon');
  if (icon) icon.innerHTML = radarPlaying
    ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'  // pause
    : '<path d="M8 5v14l11-7z"/>';  // play

  if (radarPlaying) {
    radarTimer = setInterval(() => {
      const next = (radarIdx + 1) % radarLayers.length;
      showRadarFrame(next);
    }, 500);
  } else {
    clearInterval(radarTimer);
  }
}




function renderFreeze(data, error) {
  const el = document.getElementById('freeze-content');
  if (!el) return;
  if (!data?.current) {
    el.innerHTML = `<p class="forecast-loading">Snežna meja ni na voljo.${error?.message ? ` (${error.message})` : ''}</p>`;
    return;
  }
  const cur = data.current;
  const h = cur.height;
  const elev = data.stationElev ?? 547;
  const snowLine = cur.snowLine;
  const above = snowLine != null ? Math.round(snowLine - elev) : null;
  const risk = snowLine == null ? ''
    : snowLine <= elev ? 'Sneg možen tudi pri postaji'
      : snowLine <= elev + 300 ? 'Meja sneženja blizu postaje'
        : `Meja sneženja ~${above} m nad Rakitovcem (${elev} m)`;
  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  const models = Object.entries(cur.perModel ?? {})
    .map(([n, v]) => `${n} ${v != null ? `${Math.round(v)} m` : '—'}`).join(' · ');
  const spread = cur.min != null && cur.max != null && cur.max - cur.min >= 300
    ? ` · modeli se razhajajo za ${Math.round(cur.max - cur.min)} m` : '';

  el.innerHTML = `
    <div class="freeze-hero">
      <div class="freeze-hero__val">${snowLine != null ? `≈${Math.round(snowLine / 10) * 10} m` : '—'}</div>
      <div class="freeze-hero__body">
        <span class="freeze-hero__lbl">Meja sneženja (ocena)</span>
        <span class="freeze-hero__meta">Izoterma 0 °C: ${h != null ? `${Math.round(h / 10) * 10} m` : '—'} (mediana modelov)</span>
        <span class="freeze-hero__meta">${models}${spread}</span>
        <span class="freeze-hero__risk">${risk}</span>
      </div>
    </div>
    <div class="freeze-days">
      ${(data.daily ?? []).slice(0, 5).map((d, i) => {
        const lbl = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : `${DAY_SL[d.date.getDay()]} ${d.date.getDate()}.`;
        return `<div class="freeze-day">
          <span class="freeze-day__lbl">${lbl}</span>
          <span class="freeze-day__val">${d.snowLine != null ? `≈${Math.round(d.snowLine / 10) * 10} m` : '—'}</span>
        </div>`;
      }).join('')}
    </div>
    <p class="tide-note"><span class="src-tag src-tag--calc">izračun</span> Open-Meteo (ECMWF, ICON, GFS): izoterma 0 °C iz profila temperature, meja sneženja ≈ izoterma − 300 m (ocena, poldne). Ni uradna ocena ARSO.</p>`;
}

function renderSnowForecast(data, error) {
  const el = document.getElementById('snow-content');
  const sub = document.getElementById('snow-sub');
  if (!el) return;
  if (!data?.days?.length) {
    el.innerHTML = `<p class="forecast-loading">Snežna napoved ni na voljo.${error?.message ? ` (${error.message})` : ''}</p>`;
    return;
  }

  const DAY_SL = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
  const elev = data.stationElev ?? 500;
  const total = data.totalSnow ?? 0;
  const next = data.nextSnow;
  let headline = 'Brez snega v naslednjih 7 dneh';
  if (total >= 0.5) {
    headline = `Skupaj ~${total < 1 ? total.toFixed(1) : Math.round(total)} cm snega (7 dni)`;
  } else if (next?.kind === 'mix') {
    headline = 'Možna mešanica / mokri sneg';
  }

  if (sub) {
    sub.textContent = next && next.snow >= 0.5
      ? `Naslednji sneg: ${DAY_SL[next.date.getDay()]} ${next.date.getDate()}. · ${next.snow.toFixed(1)} cm`
      : `Rakitovec · ${elev} m · 7 dni`;
  }

  const hoursWithSnow = (data.next48 ?? []).filter((h) => (h.snow ?? 0) >= 0.05).slice(0, 12);

  el.innerHTML = `
    <div class="snow-hero">
      <span class="snow-hero__emoji">${total >= 5 ? '❄️' : total >= 0.5 ? '🌨️' : next?.kind === 'mix' ? '🌧️❄️' : '🌤️'}</span>
      <div class="snow-hero__body">
        <span class="snow-hero__title">${headline}</span>
        <span class="snow-hero__meta">Postaja ${elev} m · Open-Meteo</span>
      </div>
    </div>
    <div class="snow-days">
      ${data.days.map((d, i) => {
        const lbl = i === 0 ? 'Danes' : i === 1 ? 'Jutri' : `${DAY_SL[d.date.getDay()]} ${d.date.getDate()}.`;
        const snowStr = d.snow >= 0.1 ? `${d.snow < 1 ? d.snow.toFixed(1) : Math.round(d.snow)} cm` : '·';
        const kindCls = d.kind === 'snow' ? 'snow-day--snow' : d.kind === 'mix' ? 'snow-day--mix' : '';
        const freezeStr = d.freeze != null ? `${Math.round(d.freeze)} m` : '—';
        return `<div class="snow-day ${kindCls}">
          <span class="snow-day__lbl">${lbl}</span>
          <span class="snow-day__icon">${wmoIcon(d.code)}</span>
          <span class="snow-day__snow">${snowStr}</span>
          <span class="snow-day__t">${d.max != null ? Math.round(d.max) : '—'}° / ${d.min != null ? Math.round(d.min) : '—'}°</span>
          <span class="snow-day__fl" title="Izoterma 0 °C (mediana modelov)">${freezeStr}</span>
        </div>`;
      }).join('')}
    </div>
    ${hoursWithSnow.length ? `
      <div class="snow-hours-head">Urno sneženje (naslednje ure)</div>
      <div class="snow-hours">
        ${hoursWithSnow.map((h) => {
          const hh = h.time.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' });
          return `<div class="snow-hour">
            <span class="snow-hour__t">${hh}</span>
            <span class="snow-hour__v">${h.snow.toFixed(1)} cm</span>
            <span class="snow-hour__temp">${h.temp != null ? Math.round(h.temp) + '°' : ''}</span>
          </div>`;
        }).join('')}
      </div>` : ''}
    <p class="tide-note">cm = novi sneg · številka = izoterma 0 °C (mediana modelov, poldne)</p>`;
}

function renderWarnings(warnings) {
  const el = document.getElementById('warn-list');
  const card = document.getElementById('warn-card');
  if (!el) return;
  // Dnevi 1–3 pokriva urni motor opozoril (alerts-engine); tukaj ostane daljši pogled
  warnings = (warnings ?? []).filter((w) => (w.day ?? 99) >= 4);
  if (!warnings.length) {
    el.innerHTML = '<p class="warn-none">✅ Naš izračun ne zaznava izrednih pojavov v dneh 4–16.</p>';
    return;
  }
  const LEVEL_COLOR = { yellow: '#fbbf24', orange: '#f97316', red: '#f43f5e' };
  el.innerHTML = warnings.map(w => {
    const levelLabel = w.level === 'yellow' ? 'Rumena' : w.level === 'orange' ? 'Oranžna' : 'Rdeča';
    const link = w.href
      ? `<a class="warn-row__link" href="${w.href}">Podrobnosti →</a>`
      : '';
    return `
    <div class="warn-row warn-row--${w.level}">
      <span class="warn-row__bar" style="background:${LEVEL_COLOR[w.level]}" aria-hidden="true"></span>
      <span class="warn-row__icon" aria-hidden="true">${w.icon}</span>
      <div class="warn-row__body">
        <span class="warn-row__title">${w.title}</span>
        <span class="warn-row__desc">${w.desc}</span>
        ${link}
      </div>
      <span class="warn-row__badge warn-row__badge--${w.level}"><span class="sr-only">Resnost: </span>${levelLabel}</span>
    </div>`;
  }).join('');
}

async function load() {
  setStatus('Nalagam napoved…');
  loadAlerts().then((r) => renderDetailAlerts(r)).catch((e) => renderDetailAlerts(null, e.message));
  try {
    const [forecast, hourly, sea, aq, fire, warnings, waves, windFc, models, freeze, snow, meteogram] = await Promise.allSettled([
      fetchForecast(),
      fetchHourlyForecast(),
      fetchSeaTemp(),
      fetchAirQuality(),
      getFireDanger(),
      fetchWarnings(),
      fetchWindyWaves(),
      fetchWindForecast(),
      fetchModelComparison(),
      fetchFreezingLevel(),
      fetchSnowForecast(),
      fetchMeteogramEnsemble({ days: 7, stepHours: 3 }),
    ]);

    if (forecast.status === 'fulfilled') renderForecast(forecast.value);
    else renderForecast(null);

    if (hourly.status === 'fulfilled') renderHourly(hourly.value);
    else renderHourly(null);

    if (sea.status === 'fulfilled') renderSeaTemp(sea.value);
    else renderSeaTemp(null);

    if (aq.status === 'fulfilled') renderAirQuality(aq.value);
    else renderAirQuality(null);

    if (fire.status === 'fulfilled') renderFireDanger(fire.value);
    else renderFireDanger(null, fire.reason);

    if (warnings.status === 'fulfilled') {
      renderWarnings(warnings.value);
      notifyWarnings(warnings.value);
      saveWeatherContext({ alertCount: warnings.value?.length || 0 });
    } else {
      renderWarnings([]);
      saveWeatherContext({ alertCount: 0 });
    }

    if (freeze.status === 'fulfilled') renderFreeze(freeze.value);
    else renderFreeze(null, freeze.reason);

    if (snow.status === 'fulfilled') renderSnowForecast(snow.value);
    else renderSnowForecast(null, snow.reason);

    if (waves.status === 'fulfilled') renderWaves(waves.value);
    else renderWaves(null);

    if (windFc.status === 'fulfilled') renderWindChart(windFc.value);
    else renderWindChart([]);

    if (models.status === 'fulfilled') renderModelComparison(models.value);
    else renderModelComparison(null, models.reason);

    if (meteogram.status === 'fulfilled') renderMeteogram(meteogram.value);
    else renderMeteogram(null, meteogram.reason);

    if (hourly.status === 'fulfilled') {
      renderTempChart(hourly.value);
      renderHailRisk(hourly.value);
    }
    if (forecast.status === 'fulfilled') renderSunriseDays(forecast.value);

    // Plima se računa lokalno, ne zahteva API klica
    renderTides();

    setStatus(`Posodobljeno ${new Date().toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })}`);
  } catch (err) {
    setStatus(`Napaka: ${err.message}`, true);
  }
}

function refreshArsoRadar() {
  const img = document.getElementById('radar-img');
  const info = document.getElementById('radar-arso-updated');
  if (!img) return;
  img.src = `https://meteo.arso.gov.si/uploads/probase/www/observ/radar/si0-rm-anim.gif?t=${Date.now()}`;
  if (info) info.textContent = `Posodobljeno: ${new Date().toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })}`;
}

/** —— Toča verjetnost (CAPE + LI) —— */
function hailLevel(cape, li) {
  // Lifted Index: < 0 nestabilno, < -4 nevarno
  // CAPE: J/kg — 0-300 nizko, 300-1000 zmerno, 1000-2500 visoko, >2500 ekstremno
  if (cape == null) return null;
  const liMod = (li != null && li < -2) ? 1 : 0; // bonus za negativni LI
  if (cape > 2000 || (cape > 1000 && liMod)) return { lvl: 3, label: 'Nevarno', color: '#ef4444', icon: '🔴' };
  if (cape > 1000 || (cape > 500  && liMod)) return { lvl: 2, label: 'Visoko',  color: '#f97316', icon: '🟠' };
  if (cape > 300  || (cape > 100  && liMod)) return { lvl: 1, label: 'Zmerno',  color: '#facc15', icon: '🟡' };
  return { lvl: 0, label: 'Nizko', color: '#34d399', icon: '🟢' };
}

function renderHailRisk(hours) {
  const el = document.getElementById('hail-content');
  if (!el || !hours?.length) return;

  // Aggeriraj po dnevu: max CAPE, min LI
  const days = new Map();
  for (const h of hours) {
    const key = h.time.toLocaleDateString('sl-SI', { timeZone: 'Europe/Ljubljana' });
    const d = days.get(key) ?? { time: h.time, cape: 0, li: null };
    if (h.cape != null && h.cape > d.cape) d.cape = h.cape;
    if (h.li  != null && (d.li == null || h.li < d.li)) d.li = h.li;
    days.set(key, d);
  }

  const DAY_SL = ['ned','pon','tor','sre','čet','pet','sob'];
  const today = new Date().toLocaleDateString('sl-SI', { timeZone: 'Europe/Ljubljana' });
  const rows = [...days.values()].slice(0, 5);

  el.innerHTML = `<div class="hail-days">${rows.map((d, i) => {
    const lv = hailLevel(d.cape, d.li);
    if (!lv) return '';
    const key = d.time.toLocaleDateString('sl-SI', { timeZone: 'Europe/Ljubljana' });
    const lbl = key === today ? 'Danes' : i === 1 ? 'Jutri' : DAY_SL[d.time.getDay()] + ' ' + d.time.getDate() + '.';
    const liStr = d.li != null ? ` · LI ${d.li > 0 ? '+' : ''}${d.li.toFixed(0)}` : '';
    return `<div class="hail-day">
      <span class="hail-day__lbl">${lbl}</span>
      <span class="hail-day__icon">${lv.icon}</span>
      <span class="hail-day__label" style="color:${lv.color}">${lv.label}</span>
      <span class="hail-day__cape">CAPE ${Math.round(d.cape)}${liStr}</span>
    </div>`;
  }).join('')}</div>
  <p class="hail-note">CAPE = energija nevihte (J/kg) · LI = dvigljivost zraka</p>`;
}

/** —— Satelitska slika (EUMETSAT WMS) —— */
let satLayer = 'msg_fes:rgb_naturalenhncd';

function satelliteUrl(layer) {
  // Zaokroži na zadnjih 15 min (interval Meteosat); -30 min za zamudo procesiranja
  const ms = Date.now() - 30 * 60 * 1000;
  const slot = new Date(ms - (ms % (15 * 60 * 1000)));
  const time = slot.toISOString().slice(0, 19) + 'Z';
  const bbox = '7,42,22,50'; // Slovenija + širša okolica
  return `https://view.eumetsat.int/geoserver/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap`
    + `&LAYERS=${encodeURIComponent(layer)}&BBOX=${bbox}&WIDTH=700&HEIGHT=460`
    + `&SRS=EPSG:4326&FORMAT=image/jpeg&TIME=${encodeURIComponent(time)}`;
}

function refreshSatellite() {
  const img = document.getElementById('satellite-img');
  const info = document.getElementById('satellite-updated');
  if (!img) return;
  const newImg = new Image();
  newImg.onload = () => {
    img.src = newImg.src;
    if (info) info.textContent = `Posodobljeno: ${new Date().toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' })}`;
  };
  newImg.src = satelliteUrl(satLayer);
}

function initSatellite() {
  document.querySelectorAll('.sat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sat-btn').forEach(b => b.classList.remove('sat-btn--active'));
      btn.classList.add('sat-btn--active');
      satLayer = btn.dataset.layer;
      refreshSatellite();
    });
  });
  refreshSatellite();
  setInterval(refreshSatellite, 15 * 60 * 1000);
}

async function init() {
  initPwaUpdates();
  initContrast();
  initNotifications();
  $('#btn-reload')?.addEventListener('click', load);

  await load();
  setInterval(load, 30 * 60 * 1000);

  // Napoved za lokacijo
  initLocationForecast();

  // Leaflet + RainViewer
  await initRadarMap();
  document.getElementById('radar-play')?.addEventListener('click', toggleRadarPlay);
  setInterval(loadRadarFrames, 10 * 60 * 1000);

  // ARSO GIF
  refreshArsoRadar();
  setInterval(refreshArsoRadar, 10 * 60 * 1000);

  // Satelit
  initSatellite();

  // Kombinirana napoved IKOPER43 (lazy)
  lazyInitCombined();
}

init();
