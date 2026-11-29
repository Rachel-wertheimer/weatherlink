// עמוד הבית: "היום" במסך מלא → גוללים → "השבוע הקרוב" → כל הנתונים → פורום
import { initShell, fillIcons } from './shell.js';
import { buildMock } from './data/mock.js';
import { israelDate, addDays } from './data/summary.js';
import { lineChart, compass } from './charts.js';
import { heroArt, icons, landscape } from './icons.js';
import { api, catById } from './forum/api.js';
import * as f from './format.js';

const REFRESH_MS = 60_000;
const FORECAST_REFRESH_MS = 10 * 60_000;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TZ = 'Asia/Jerusalem';
const israelHour = (t = Date.now()) => +new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: TZ }).format(t);
const noon = (day) => new Date(`${day}T12:00:00Z`);
const WEEKDAY = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
const LONG_DATE = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
const KIND_LABEL = { sun: 'בהיר', cloud: 'מעונן חלקית', overcast: 'מעונן', rain: 'גשום', storm: 'סוער', moon: 'לילה בהיר' };

// מצב משותף בין החלקים
let weather = null;   // תשובת /api/weather (או דמו)
let fcData = null;    // תשובת /api/forecast
let lastHist = [];
let lastForecastMode = false;

// ======================================================================
// נתונים
// ======================================================================
async function getWeather() {
  try {
    const j = await (await fetch('/api/weather', { cache: 'no-store' })).json();
    if (j.source === 'weatherlink' || j.source === 'ims') return j;
  } catch { /* אין שרת */ }
  return buildMock();
}
async function getForecast() {
  try { return await (await fetch('/api/forecast', { cache: 'no-store' })).json(); } catch { return null; }
}

// ======================================================================
// עזרים
// ======================================================================
const row = (label, value) => (String(value).startsWith('—') ? '' :
  `<div class="flex justify-between gap-3"><dt class="text-ink-muted">${label}</dt><dd class="num font-bold">${value}</dd></div>`);

function skyFor(c) {
  if (c.rainRate > 0 || c.kind === 'rain' || c.kind === 'storm') return 'rain';
  const h = israelHour();
  if (h < 6 || h >= 19) return 'night';
  if (h < 8) return 'dawn';
  if (h >= 17) return 'dusk';
  return 'day';
}
function artFor(c, sky) {
  if (c.kind) return sky === 'night' && c.kind === 'sun' ? 'moon' : c.kind;
  if (c.rainRate > 0) return 'rain';
  if (sky === 'night') return 'moon';
  if (c.hum > 85 || (c.solar != null && c.solar < 250)) return 'cloud';
  return 'sun';
}
function greeting() {
  const h = israelHour();
  if (h >= 5 && h < 12) return 'בוקר טוב';
  if (h >= 12 && h < 17) return 'צהריים טובים';
  if (h >= 17 && h < 21) return 'ערב טוב';
  return 'לילה טוב';
}

/** טיפ אישי ממזג האוויר – מוצג בבועת הדיבור של הדמות */
function advice(c, today, next) {
  const tips = [];
  const rainMax = Math.max(c.rainChance || 0, ...next.slice(0, 12).map((h) => h.rainChance || 0));
  if (c.rainRate > 0 || rainMax >= 50 || ['rain', 'storm'].includes(c.kind)) tips.push('כדאי לקחת מטרייה ☂️');
  const t = c.temp;
  if (t != null) {
    if (t < 10) tips.push('קר! מעיל חם וצעיף 🧣');
    else if (t < 17) tips.push('ז׳קט או סוודר יספיקו 🧥');
    else if (t < 24) tips.push('נעים בחוץ – שרוול ארוך דק 👕');
    else if (t < 30) tips.push('חמים ונעים – בגדים קלים 😎');
    else tips.push('חם מאוד – שתו הרבה מים 💧');
  }
  if ((c.uv ?? 0) >= 6) tips.push('אל תשכחו קרם הגנה 🧴');
  if ((c.gust ?? 0) >= 50) tips.push('משבים חזקים – היזהרו 🌬️');
  const range = today?.min != null && today?.max != null ? ` בין ${f.deg(today.min, 0)} ל-${f.deg(today.max, 0)}` : '';
  return `${f.describe(c)}${range}. ${tips.slice(0, 2).join(' ')}`;
}

function tempRange(min, max, cur, label) {
  if (min == null || max == null || cur == null) return '';
  const pos = Math.min(100, Math.max(0, ((cur - min) / (max - min || 1)) * 100));
  return `
    <div class="relative h-3 rounded-full" style="background:linear-gradient(90deg,#38bdf8,#a78bfa,#fb923c,#ef4444)" dir="ltr" aria-hidden="true">
      <span class="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white shadow-md" style="left:${pos}%;background:var(--c-temp)"></span>
    </div>
    <div class="mbs-1.5 flex justify-between text-sm text-ink-muted" dir="ltr" aria-hidden="true"><span>${f.deg(min)}</span><span>${f.deg(max)}</span></div>
    <p class="sr-only">הטמפרטורה עכשיו ${f.deg(cur)}, ${label} בין ${f.deg(min)} ל-${f.deg(max)}.</p>`;
}

function humGauge(h) {
  const r = 34, C = 2 * Math.PI * r, v = Math.max(0, Math.min(100, h ?? 0));
  return `<svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label="לחות ${f.pct(h)}">
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="var(--line)" stroke-width="9"/>
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="var(--c-hum)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(C * v) / 100} ${C}" transform="rotate(-90 46 46)"/>
    <text x="46" y="52" text-anchor="middle" font-size="18" font-weight="800" fill="var(--ink)" font-family="Rubik, Heebo, sans-serif">${f.n(h, 0)}%</text>
  </svg>`;
}

function uvScale(uv) {
  if (uv == null) return '';
  const pos = Math.min(100, (uv / 11) * 100);
  return `<div class="relative h-2.5 rounded-full" dir="ltr" aria-hidden="true" style="background:linear-gradient(90deg,#22c55e 0%,#eab308 27%,#f97316 50%,#ef4444 72%,#a855f7 100%)">
      <span class="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-slate-900 shadow" style="left:${pos}%"></span>
    </div>
    <div class="mbs-1 flex justify-between text-xs text-ink-muted" dir="ltr" aria-hidden="true"><span>0</span><span>3</span><span>6</span><span>8</span><span>11+</span></div>`;
}

const chip = (icon, label, value) => (value == null || String(value).startsWith('—') ? '' :
  `<li class="glass inline-flex items-center gap-2 px-3.5 py-2"><span class="inline-block h-5 w-5" aria-hidden="true">${icons[icon]}</span><span class="text-sm text-white/90">${label}</span><b class="num">${value}</b></li>`);

// ======================================================================
// היום (Hero)
// ======================================================================
function todayForecast() {
  const today = israelDate();
  const ims = fcData?.ims?.days?.find((d) => d.date === today);
  if (ims) return ims;
  if (weather?.today) return weather.today;
  const temps = (weather?.history || []).map((h) => h.temp).filter((v) => v != null);
  return temps.length ? { min: Math.round(Math.min(...temps)), max: Math.round(Math.max(...temps)), fromHistory: true } : null;
}
function nextHours() {
  return fcData?.ims?.next24?.length ? fcData.ims.next24 : weather?.next24 || [];
}

function renderHero() {
  if (!weather) return;
  const d = weather;
  const c = d.current;
  const ts = c.ts ? c.ts * 1000 : Date.now();
  const sky = skyFor(c);
  const kind = artFor(c, sky);
  const today = todayForecast();

  $('now').dataset.sky = sky;
  $('stars').hidden = sky !== 'night';
  $('hero-art').innerHTML = heroArt(kind);
  $('glow').style.background = { sun: '#fde68a', moon: '#c7d2fe', cloud: '#fef3c7', overcast: '#e2e8f0', rain: '#93c5fd', storm: '#a5b4fc' }[kind] || '#fde68a';
  $('station-name').textContent = d.stationName || 'התחנה שלי';
  const badge = $('source-badge');
  badge.hidden = d.source === 'weatherlink';
  if (d.source === 'ims') {
    badge.textContent = 'נתוני אמת · השירות המטאורולוגי';
    badge.classList.replace('bg-amber-300', 'bg-emerald-300');
  }
  $('greeting').textContent = greeting();
  $('today-date').textContent = LONG_DATE.format(new Date());
  $('hero-temp').textContent = c.temp == null ? '--°' : `${f.n(c.temp)}°`;
  $('hero-cond').textContent = f.describe(c);
  $('hero-feels').textContent = f.deg(f.feelsLike(c));
  const label = today?.fromHistory ? '24 ש׳' : 'היום';
  $('hero-max-label').textContent = `↑ מקס׳ ${label}:`;
  $('hero-min-label').textContent = `↓ מינ׳ ${label}:`;
  $('hero-max').textContent = f.deg(today?.max, 0);
  $('hero-min').textContent = f.deg(today?.min, 0);
  $('updated').textContent = `עודכן ${f.time(ts)} · ${f.dateTime(ts).split(',')[0]}`;

  $('hero-chips').innerHTML =
    chip('hum', 'לחות', c.hum == null ? null : f.pct(c.hum)) +
    chip('wind', 'רוח', c.wind == null ? null : `${f.kmh(c.wind)}${c.windDir != null ? ` · ${f.dirName(c.windDir)}` : ''}`) +
    chip('rain', c.rainDay != null ? 'גשם היום' : 'סיכוי לגשם', c.rainDay != null ? f.mm(c.rainDay) : c.rainChance != null ? f.pct(c.rainChance) : null) +
    chip('sun', 'UV', c.uv == null ? null : `${f.n(c.uv)} ${f.uvText(c.uv)}`);

  const bubble = $('bubble');
  bubble.textContent = `${greeting()}! ${advice(c, today, nextHours())}`;
  bubble.hidden = false;

  renderHours();
}

function renderHours() {
  const next = nextHours().slice(0, 24);
  $('hours-wrap').hidden = !next.length;
  if (!next.length) return;
  const nowH = israelHour();
  $('hours').innerHTML = next.map((h, i) => {
    const hour = israelHour(h.t);
    const night = hour < 6 || hour >= 19;
    const kind = h.kind === 'sun' && night ? 'moon' : h.kind || 'cloud';
    const isNow = i === 0 && hour === nowH;
    return `<li class="hour-pill ${isNow ? 'is-now' : ''}">
      <span class="block text-sm font-bold">${isNow ? 'עכשיו' : `${String(hour).padStart(2, '0')}:00`}</span>
      <span class="art block">${heroArt(kind)}</span>
      <span class="num block font-display text-lg font-bold">${f.n(h.temp, 0)}°</span>
      ${h.rainChance ? `<span class="num block text-xs text-white/90"><span aria-hidden="true">💧</span>${h.rainChance}%<span class="sr-only"> סיכוי לגשם</span></span>` : ''}
      <span class="sr-only">${esc(h.desc || KIND_LABEL[kind] || '')}</span>
    </li>`;
  }).join('');
}

// ======================================================================
// השבוע הקרוב
// ======================================================================
function weekDays() {
  const admin = fcData?.forecast;
  const ims = fcData?.ims;
  const imsByDate = Object.fromEntries((ims?.days || []).map((d) => [d.date, d]));
  const today = israelDate();
  if (admin?.days?.length) {
    return {
      source: 'admin', headline: admin.headline, updatedAt: admin.updatedAt,
      days: admin.days.filter((d) => d.date >= today).map((d) => ({ ...d, desc: d.text || KIND_LABEL[d.icon], hours: imsByDate[d.date]?.hours || [] })),
    };
  }
  if (ims?.days?.length) {
    return { source: 'ims', headline: admin?.headline || ims.days[0]?.text, days: ims.days.filter((d) => d.date >= today) };
  }
  return { source: null, days: [] };
}

function renderWeek() {
  const w = weekDays();
  const list = $('week-list');
  $('week-empty').hidden = w.days.length > 0;
  $('week-headline').hidden = !w.headline;
  $('week-headline').textContent = w.headline || '';
  $('week-source').innerHTML = w.source === 'ims'
    ? `תחזית ל${esc(fcData.ims.location?.name || '')} · מקור: <a class="underline" href="${fcData.ims.credit.url}" target="_blank" rel="noopener">${fcData.ims.credit.name}<span class="sr-only"> (בלשונית חדשה)</span></a>`
    : w.source === 'admin' ? `התחזית של החזאי שלנו${w.updatedAt ? ` · עודכנה ${f.dateTime(w.updatedAt)}` : ''}` : '';
  if (!w.days.length) { list.innerHTML = ''; return; }

  const mins = w.days.map((d) => d.min).filter((v) => v != null);
  const maxs = w.days.map((d) => d.max).filter((v) => v != null);
  const lo = Math.min(...mins, ...maxs), hi = Math.max(...mins, ...maxs);
  const today = israelDate(), tomorrow = addDays(today, 1);

  list.innerHTML = w.days.map((d, i) => {
    const name = d.date === today ? 'היום' : d.date === tomorrow ? 'מחר' : WEEKDAY.format(noon(d.date));
    const [, m, dd] = d.date.split('-');
    const kind = d.icon || 'sun';
    const start = d.min != null ? ((d.min - lo) / (hi - lo || 1)) * 100 : 0;
    const width = d.min != null && d.max != null ? Math.max(4, ((d.max - d.min) / (hi - lo || 1)) * 100) : 0;
    const rainMax = Math.max(0, ...(d.hours || []).map((h) => h.rainChance || 0));
    const hasHours = (d.hours || []).length > 0;
    return `<li class="day-card reveal ${d.date === today ? 'is-today' : ''}" style="transition-delay:${Math.min(i, 6) * 60}ms">
      <${hasHours ? 'button type="button"' : 'div'} class="day-head" ${hasHours ? `aria-expanded="false" aria-controls="dh-${d.date}"` : ''}>
        <span class="d-name"><span class="block font-display text-xl font-bold">${name}</span><span class="block text-sm text-ink-muted">${dd}.${m}${name === 'היום' || name === 'מחר' ? ` · ${WEEKDAY.format(noon(d.date))}` : ''}</span></span>
        <span class="d-art art-tile k-${kind}" aria-hidden="true">${heroArt(kind)}</span>
        <span class="d-desc"><span class="block font-bold">${esc(d.desc || KIND_LABEL[kind] || '')}</span>
          ${rainMax ? `<span class="block text-sm" style="color:var(--c-rain)"><span aria-hidden="true">💧</span> עד ${rainMax}% סיכוי לגשם</span>` : ''}</span>
        <span class="d-range range">
          <span class="num w-10 text-ink-muted"><span class="sr-only">מינימום </span>${d.min ?? '–'}°</span>
          <span class="range-track" aria-hidden="true"><span class="range-fill" style="inset-inline-start:${start}%;width:${width}%"></span></span>
          <span class="num w-10 font-display text-lg font-bold"><span class="sr-only">מקסימום </span>${d.max ?? '–'}°</span>
        </span>
        ${hasHours ? `<span class="d-chev" aria-hidden="true">${icons.chevron}</span><span class="sr-only">– הצגת התחזית לפי שעות</span>` : ''}
      </${hasHours ? 'button' : 'div'}>
      ${hasHours ? `<div class="day-hours" id="dh-${d.date}" hidden>
        <p class="mbe-2 text-sm font-bold text-ink-muted">${name} לפי שעות</p>
        <ol class="mini-hours">${d.hours.map((h) => {
          const night = h.hour < 6 || h.hour >= 19;
          const k = h.kind === 'sun' && night ? 'moon' : h.kind;
          return `<li class="mini-hour"><span class="block text-xs font-bold">${String(h.hour).padStart(2, '0')}:00</span>
            <span class="art art-tile k-${k} block">${heroArt(k)}</span>
            <span class="num block font-bold">${h.temp ?? '–'}°</span>
            ${h.rainChance ? `<span class="num block text-xs" style="color:var(--c-rain)">${h.rainChance}%<span class="sr-only"> גשם</span></span>` : ''}
            <span class="sr-only">${esc(h.desc || '')}</span></li>`;
        }).join('')}</ol>
      </div>` : ''}
    </li>`;
  }).join('');
  observeReveal(list);
}

$('week-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button.day-head');
  if (!btn) return;
  const open = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', String(!open));
  $(btn.getAttribute('aria-controls')).hidden = open;
});

// ======================================================================
// כל הנתונים
// ======================================================================
function renderDetails() {
  if (!weather) return;
  const d = weather;
  const c = d.current;
  const hist = d.history || [];
  const today = todayForecast();
  const temps = hist.map((h) => h.temp).filter((v) => v != null);

  $('temp-range').innerHTML = temps.length
    ? tempRange(Math.min(...temps), Math.max(...temps), c.temp, 'ב-24 השעות האחרונות')
    : tempRange(today?.min, today?.max, c.temp, 'והתחזית להיום');
  $('list-temp').innerHTML = row('עכשיו', f.deg(c.temp)) + row('נקודת טל', f.deg(c.dewPoint));
  $('hum-gauge').innerHTML = humGauge(c.hum);
  $('list-hum').innerHTML = row('לחות יחסית', f.pct(c.hum)) + row('נקודת טל', f.deg(c.dewPoint));

  const dirLabel = `${f.dirName(c.windDir)}${c.windDir != null ? ` (${f.n(c.windDir, 0)}°)` : ''}`;
  compass($('compass'), c.windDir, `כיוון הרוח: ${dirLabel}`);
  $('list-wind').innerHTML = row('עכשיו', f.kmh(c.wind)) + row('ממוצע 10 ד׳', f.kmh(c.windAvg10)) + row('משב', f.kmh(c.gust)) +
    (c.windDir != null ? `<p class="text-sm font-medium">${esc(dirLabel)}</p>` : '');

  const next = nextHours();
  $('rain-list').innerHTML = d.source === 'ims'
    ? row('סיכוי לגשם כעת', f.pct(c.rainChance)) +
      row('צפוי ב-24 השעות הקרובות', f.mm(next.reduce((s, h) => s + (h.rain || 0), 0))) +
      row('סיכוי מרבי ב-24 ש׳', f.pct(Math.max(0, ...next.map((h) => h.rainChance || 0))))
    : row('עוצמה כעת', c.rainRate == null ? '—' : `${f.n(c.rainRate)} מ״מ/ש׳`) + row('היום', f.mm(c.rainDay)) +
      row('באירוע הנוכחי', f.mm(c.rainStorm)) + row('החודש', f.mm(c.rainMonth)) + row('מתחילת השנה', f.mm(c.rainYear));

  $('c-bar').closest('article').hidden = c.pressure == null;
  $('bar-big').innerHTML = c.pressure == null ? '—' : `${f.n(c.pressure)} <span class="text-lg font-medium text-ink-muted">hPa</span>`;
  const tr = c.pressureTrend;
  $('bar-trend').innerHTML = tr == null ? '' :
    `<span aria-hidden="true" class="text-2xl" style="color:var(--c-bar)">${tr < -0.4 ? '↘' : tr > 0.4 ? '↗' : '→'}</span>
     <span>${f.trendText(tr)} <span class="num text-ink-muted">(${tr > 0 ? '+' : ''}${f.n(tr)} ב-3 שעות)</span></span>`;

  $('list-sun').innerHTML = row('קרינת שמש', c.solar == null ? '—' : `${f.n(c.solar, 0)} W/m²`) + row('מדד UV', c.uv == null ? '—' : `${f.n(c.uv)} – ${f.uvText(c.uv)}`);
  $('uv-scale').innerHTML = uvScale(c.uv);
  $('list-feel').innerHTML = row('מרגיש כמו', f.deg(f.feelsLike(c))) + row('מדד חום', f.deg(c.heatIndex)) + row('צינת רוח', f.deg(c.windChill)) + row('THSW (בשמש)', f.deg(c.thsw));

  // גרפים: היסטוריה מהתחנה, ואם אין – תחזית שמ״י ל-24 השעות הקרובות
  const forecastMode = !hist.length && next.length > 0;
  $('graphs-title').textContent = forecastMode ? '24 השעות הקרובות – תחזית שמ״י' : '24 השעות האחרונות';
  renderCharts(forecastMode ? next : hist, forecastMode);
}

function renderCharts(hist, forecastMode = lastForecastMode) {
  lastHist = hist;
  lastForecastMode = forecastMode;
  const box = $('charts');
  $('no-history').hidden = hist.length > 0;
  box.innerHTML = '';
  if (!hist.length) return;
  const css = getComputedStyle(document.documentElement);
  const color = (v) => css.getPropertyValue(v).trim();
  const add = (cfg) => {
    if (!hist.some((h) => cfg.series.some((s) => h[s.key] != null))) return;
    const host = document.createElement('section');
    box.appendChild(host);
    lineChart(host, { data: hist, ...cfg });
  };
  add({ title: 'טמפרטורה', unit: '°C', area: true, series: [{ key: 'temp', label: 'טמפרטורה', color: color('--c-temp') }] });
  add({ title: 'לחות יחסית', unit: '%', digits: 0, area: true, series: [{ key: 'hum', label: 'לחות', color: color('--c-hum') }] });
  add({ title: 'רוח ומשבים', unit: 'קמ״ש', digits: 0, series: [{ key: 'wind', label: 'רוח ממוצעת', color: color('--series-1') }, { key: 'gust', label: 'משב', color: color('--series-2') }] });
  add({ title: 'לחץ ברומטרי', unit: 'hPa', area: true, series: [{ key: 'pressure', label: 'לחץ', color: color('--c-bar') }] });
  if (forecastMode) add({ title: 'סיכוי לגשם', unit: '%', digits: 0, area: true, series: [{ key: 'rainChance', label: 'סיכוי לגשם', color: color('--c-rain') }] });
}

// ======================================================================
// אזהרות שמ״י
// ======================================================================
const SEVERITY = {
  2: ['התראה מוקדמת צהובה', '#fef9c3', '#ca8a04'], 3: ['אזהרה צהובה', '#fef9c3', '#ca8a04'],
  4: ['אזהרה כתומה', '#ffedd5', '#ea580c'], 5: ['התראה מוקדמת כתומה', '#ffedd5', '#ea580c'],
  6: ['התראה מוקדמת אדומה', '#fee2e2', '#dc2626'], 7: ['אזהרה אדומה', '#fee2e2', '#dc2626'],
};
function renderWarnings() {
  const ims = fcData?.ims;
  const box = $('warnings');
  const list = (ims?.warnings || []).filter((w) => SEVERITY[w.severity]);
  box.hidden = !list.length;
  if (!list.length) return;
  box.innerHTML = `<div class="mx-auto max-w-6xl space-y-2 px-4 py-3">
    <h2 class="sr-only">אזהרות מזג אוויר של השירות המטאורולוגי</h2>
    ${list.map((w) => {
      const [label, bg, edge] = SEVERITY[w.severity];
      return `<div class="flex items-start gap-3 rounded-2xl p-4 text-slate-900 shadow" style="background:${bg};border-inline-start:6px solid ${edge}">
        <span aria-hidden="true" class="text-2xl leading-none">⚠️</span>
        <div><p class="font-bold">${label} · ${esc(ims.location?.name || '')}</p><p dir="auto">${esc(w.text)}</p>
        <p class="text-sm text-slate-700">בתוקף ${f.dateTime(w.from)} – ${f.time(w.to)} · מקור: השירות המטאורולוגי</p></div>
      </div>`;
    }).join('')}</div>`;
}

// ======================================================================
// פורום
// ======================================================================
async function renderForumTeaser() {
  const ul = $('forum-latest');
  try {
    const { items } = await api.listThreads({ sort: 'activity', page: 1 });
    ul.innerHTML = items.slice(0, 4).map((t) => {
      const cat = catById(t.category);
      return `<li><a href="/forum.html#/t/${encodeURIComponent(t.id)}" class="flex items-center gap-4 px-6 py-4 hover:bg-[var(--surface-2)]">
        <span class="cat-badge shrink-0" style="--tone:${cat.tone}">${cat.name}</span>
        <span class="grow truncate font-bold" dir="auto">${esc(t.title)}</span>
        <span class="flex shrink-0 items-center gap-1 text-sm text-ink-muted"><span class="inline-block h-4 w-4">${icons.chat}</span>${t.replies}<span class="sr-only">תגובות</span></span>
      </a></li>`;
    }).join('') || '<li class="px-6 py-4 text-ink-muted">עדיין אין דיונים – פתחו את הראשון!</li>';
  } catch {
    ul.innerHTML = '<li class="px-6 py-4 text-ink-muted">לא הצלחנו לטעון את הפורום כרגע.</li>';
  }
}

// ======================================================================
// הופעה בגלילה
// ======================================================================
let io;
function observeReveal(root = document) {
  if (!document.documentElement.classList.contains('js-reveal')) return;
  io ||= new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  root.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
}

// ======================================================================
// הפעלה
// ======================================================================
async function refreshWeather() {
  weather = await getWeather();
  renderHero();
  renderDetails();
}
async function refreshForecast() {
  fcData = await getForecast();
  renderWarnings();
  renderWeek();
  if (weather) { renderHero(); renderDetails(); }
}

$('landscape').innerHTML = landscape();
initShell({ onThemeChange: () => renderCharts(lastHist) });
fillIcons();
observeReveal();
refreshWeather();
refreshForecast();
renderForumTeaser();
setInterval(() => document.visibilityState === 'visible' && refreshWeather(), REFRESH_MS);
setInterval(() => document.visibilityState === 'visible' && refreshForecast(), FORECAST_REFRESH_MS);
