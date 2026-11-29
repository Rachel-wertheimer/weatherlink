import { initShell } from './shell.js';
import { buildMock } from './data/mock.js';
import { lineChart, compass } from './charts.js';
import { heroArt, icons } from './icons.js';
import { api, catById } from './forum/api.js';
import * as f from './format.js';

const REFRESH_MS = 60_000;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function getData() {
  try {
    const r = await fetch('/api/weather', { cache: 'no-store' });
    const j = await r.json();
    if (j.source === 'weatherlink') return j;
    if (j.error) console.warn('WeatherLink:', j.error);
  } catch {
    console.info('אין שרת API – עוברים למצב דמו');
  }
  return buildMock();
}

const row = (label, value) =>
  `<div class="flex justify-between gap-3"><dt class="text-ink-muted">${label}</dt><dd class="num font-bold">${value}</dd></div>`;

/** שעה בישראל → מצב שמיים */
function skyFor(c) {
  if (c.rainRate > 0) return 'rain';
  const h = +new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Jerusalem' }).format(new Date());
  if (h < 6 || h >= 19) return 'night';
  if (h < 8) return 'dawn';
  if (h >= 17) return 'dusk';
  return 'day';
}
function artFor(c, sky) {
  if (c.rainRate > 0) return 'rain';
  if (sky === 'night') return 'moon';
  if (c.hum > 85 || (c.solar != null && c.solar < 250)) return 'cloud';
  return 'sun';
}

function tempRange(min, max, cur) {
  if (min == null || max == null || cur == null) return '';
  const pos = Math.min(100, Math.max(0, ((cur - min) / (max - min || 1)) * 100));
  return `
    <div class="relative h-3 rounded-full" style="background:linear-gradient(90deg,#38bdf8,#a78bfa,#fb923c,#ef4444)" dir="ltr" aria-hidden="true">
      <span class="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white shadow-md" style="left:${pos}%;background:var(--c-temp)"></span>
    </div>
    <div class="mbs-1.5 flex justify-between text-sm text-ink-muted" dir="ltr">
      <span>${f.deg(min)}</span><span>${f.deg(max)}</span>
    </div>
    <p class="sr-only">הטמפרטורה הנוכחית ${f.deg(cur)}, בטווח של ${f.deg(min)} עד ${f.deg(max)} ב-24 השעות האחרונות.</p>`;
}

function humGauge(h) {
  const r = 34, C = 2 * Math.PI * r, v = Math.max(0, Math.min(100, h ?? 0));
  return `<svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label="לחות ${f.pct(h)}">
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="var(--line)" stroke-width="9"/>
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="var(--c-hum)" stroke-width="9" stroke-linecap="round"
      stroke-dasharray="${(C * v) / 100} ${C}" transform="rotate(-90 46 46)"/>
    <text x="46" y="52" text-anchor="middle" font-size="18" font-weight="800" fill="var(--ink)" font-family="Rubik, Heebo, sans-serif">${f.n(h, 0)}%</text>
  </svg>`;
}

function uvScale(uv) {
  if (uv == null) return '';
  const pos = Math.min(100, (uv / 11) * 100);
  return `<div class="relative h-2.5 rounded-full" dir="ltr" aria-hidden="true"
      style="background:linear-gradient(90deg,#22c55e 0%,#eab308 27%,#f97316 50%,#ef4444 72%,#a855f7 100%)">
      <span class="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-slate-900 shadow" style="left:${pos}%"></span>
    </div>
    <div class="mbs-1 flex justify-between text-xs text-ink-muted" dir="ltr" aria-hidden="true"><span>0</span><span>3</span><span>6</span><span>8</span><span>11+</span></div>`;
}

function render(d) {
  const c = d.current;
  const hist = d.history || [];
  const temps = hist.map((h) => h.temp).filter((v) => v != null);
  const tMin = temps.length ? Math.min(...temps) : null;
  const tMax = temps.length ? Math.max(...temps) : null;
  const ts = c.ts ? c.ts * 1000 : Date.now();

  // Hero
  const sky = skyFor(c);
  $('now').dataset.sky = sky;
  $('stars').hidden = sky !== 'night';
  $('hero-art').innerHTML = heroArt(artFor(c, sky));
  $('station-name').textContent = d.stationName || 'התחנה שלי';
  $('source-badge').hidden = d.source !== 'demo';
  $('hero-temp').textContent = c.temp == null ? '--°' : `${f.n(c.temp)}°`;
  $('hero-cond').textContent = f.describe(c);
  $('hero-feels').textContent = f.deg(f.feelsLike(c));
  $('hero-max').textContent = f.deg(tMax);
  $('hero-min').textContent = f.deg(tMin);
  $('updated').textContent = `עדכון אחרון: ${f.dateTime(ts)}`;
  $('q-hum').textContent = f.pct(c.hum);
  $('q-wind').textContent = f.kmh(c.wind);
  $('q-rain').textContent = f.mm(c.rainDay);
  $('q-bar').textContent = c.pressure == null ? '—' : f.n(c.pressure, 0);

  // טמפרטורה
  $('temp-range').innerHTML = tempRange(tMin, tMax, c.temp);
  $('list-temp').innerHTML = row('עכשיו', f.deg(c.temp)) + row('נקודת טל', f.deg(c.dewPoint));

  // לחות
  $('hum-gauge').innerHTML = humGauge(c.hum);
  $('list-hum').innerHTML = row('לחות יחסית', f.pct(c.hum)) + row('נקודת טל', f.deg(c.dewPoint));

  // רוח
  const dirLabel = `${f.dirName(c.windDir)}${c.windDir != null ? ` (${f.n(c.windDir, 0)}°)` : ''}`;
  compass($('compass'), c.windDir, `כיוון הרוח: ${dirLabel}`);
  $('list-wind').innerHTML =
    row('עכשיו', f.kmh(c.wind)) + row('ממוצע 10 ד׳', f.kmh(c.windAvg10)) + row('משב', f.kmh(c.gust)) +
    `<p class="text-sm font-medium">${esc(dirLabel)}</p>`;

  // לחץ
  $('bar-big').innerHTML = c.pressure == null ? '—' : `${f.n(c.pressure)} <span class="text-lg font-medium text-ink-muted">hPa</span>`;
  const tr = c.pressureTrend;
  const arrow = tr == null ? '' : tr < -0.4 ? '↘' : tr > 0.4 ? '↗' : '→';
  $('bar-trend').innerHTML = tr == null ? '' :
    `<span aria-hidden="true" class="text-2xl" style="color:var(--c-bar)">${arrow}</span>
     <span>${f.trendText(tr)} <span class="num text-ink-muted">(${tr > 0 ? '+' : ''}${f.n(tr)} ב-3 שעות)</span></span>`;

  // שמש
  $('list-sun').innerHTML =
    row('קרינת שמש', c.solar == null ? '—' : `${f.n(c.solar, 0)} W/m²`) +
    row('מדד UV', c.uv == null ? '—' : `${f.n(c.uv)} – ${f.uvText(c.uv)}`);
  $('uv-scale').innerHTML = uvScale(c.uv);

  // תחושה
  $('list-feel').innerHTML =
    row('מרגיש כמו', f.deg(f.feelsLike(c))) + row('מדד חום', f.deg(c.heatIndex)) +
    row('צינת רוח', f.deg(c.windChill)) + row('THSW (בשמש)', f.deg(c.thsw));

  // גשם
  const rainItems = [
    ['עוצמה כעת', c.rainRate == null ? '—' : `${f.n(c.rainRate)}`, 'מ״מ/ש׳'],
    ['היום', f.n(c.rainDay), 'מ״מ'],
    ['באירוע הנוכחי', f.n(c.rainStorm), 'מ״מ'],
    ['החודש', f.n(c.rainMonth), 'מ״מ'],
    ['מתחילת השנה', f.n(c.rainYear), 'מ״מ'],
  ];
  $('rain-list').innerHTML = rainItems
    .map(([l, v, u]) => `<li class="glass p-4"><p class="text-sm text-white/90">${l}</p>
      <p class="num font-display text-3xl font-bold">${v} <span class="text-base font-medium">${u}</span></p></li>`)
    .join('');

  renderCharts(hist);
}

let lastHist = [];
function renderCharts(hist) {
  lastHist = hist;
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
  add({
    title: 'רוח ומשבים', unit: 'קמ״ש', digits: 0,
    series: [
      { key: 'wind', label: 'רוח ממוצעת', color: color('--series-1') },
      { key: 'gust', label: 'משב', color: color('--series-2') },
    ],
  });
  add({ title: 'לחץ ברומטרי', unit: 'hPa', area: true, series: [{ key: 'pressure', label: 'לחץ', color: color('--c-bar') }] });
}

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

async function refresh() {
  render(await getData());
}

// ===== תחזית שהמנהל כתב =====
const FC_LABEL = { sun: 'בהיר', cloud: 'מעונן חלקית', overcast: 'מעונן', rain: 'גשום', storm: 'סוער' };
const WEEKDAY = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
async function renderForecast() {
  try {
    const { forecast: fc } = await (await fetch('/api/forecast', { cache: 'no-store' })).json();
    if (!fc || (!fc.headline && !fc.days?.length)) return;
    $('forecast').hidden = false;
    $('forecast-headline').textContent = fc.headline || '';
    $('forecast-headline').hidden = !fc.headline;
    $('forecast-updated').textContent = fc.updatedAt ? `עודכן: ${f.dateTime(fc.updatedAt)}` : '';
    $('forecast-days').innerHTML = (fc.days || []).map((d) => {
      const date = new Date(`${d.date}T12:00:00Z`);
      const [y, m, dd] = d.date.split('-');
      return `<li class="metric tone-wind text-center">
        <p class="font-display text-lg font-bold">${WEEKDAY.format(date)}</p>
        <p class="text-sm text-ink-muted">${dd}.${m}.${y}</p>
        <div class="mx-auto mbs-2 h-20 w-20 rounded-2xl p-1" style="background:linear-gradient(135deg,#1e3a8a,#4338ca)">${heroArt(d.icon)}</div>
        <p class="mbs-2 font-bold">${FC_LABEL[d.icon] || ''}</p>
        <p class="num font-display text-2xl font-bold"><span class="sr-only">מקסימום </span>${d.max ?? '–'}° <span class="text-base font-medium text-ink-muted"><span aria-hidden="true">/</span><span class="sr-only">מינימום </span>${d.min ?? '–'}°</span></p>
        ${d.text ? `<p class="mbs-1 text-sm text-ink-muted" dir="auto">${esc(d.text)}</p>` : ''}
      </li>`;
    }).join('');
  } catch { /* אין שרת – בלי תחזית */ }
}

initShell({ onThemeChange: () => renderCharts(lastHist) });
refresh();
renderForecast();
renderForumTeaser();
setInterval(() => document.visibilityState === 'visible' && refresh(), REFRESH_MS);
