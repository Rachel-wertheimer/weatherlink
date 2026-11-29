import { initShell } from './shell.js';
import { lineChart } from './charts.js';
import { heroArt } from './icons.js';
import { buildDay, buildWeek } from './data/mock.js';
import { israelDate, addDays } from './data/summary.js';
import * as f from './format.js';

const $ = (id) => document.getElementById(id);
const TODAY = israelDate();
const WEEKDAY = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
const WEEKDAY_SHORT = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' });
const dmy = (day) => { const [y, m, d] = day.split('-'); return `${d}.${m}.${y}`; };
const dm = (day) => { const [, m, d] = day.split('-'); return `${d}.${m}`; };
const noon = (day) => new Date(`${day}T12:00:00Z`);

// ===== מצב (נשמר בכתובת, כך שאפשר לשתף קישור ליום מסוים) =====
const params = new URLSearchParams(location.search);
const valid = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d <= TODAY;
let end = valid(params.get('end')) ? params.get('end') : TODAY;
let sel = valid(params.get('d')) ? params.get('d') : end;
let lastDay = null;

function syncUrl() {
  const p = new URLSearchParams();
  if (end !== TODAY) p.set('end', end);
  if (sel !== end) p.set('d', sel);
  history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}`);
}

// ===== נתונים: שרת → ואם אין מפתחות, דמו =====
async function fetchWeek(endDay) {
  try {
    const j = await (await fetch(`/api/weather?week=${endDay}`)).json();
    if (j.source === 'weatherlink') return j;
    if (j.source === 'error') throw new Error(j.error);
  } catch (e) {
    if (e.message && !/fetch|JSON/i.test(e.message)) throw e;
  }
  return buildWeek(endDay);
}
async function fetchDay(day) {
  try {
    const j = await (await fetch(`/api/weather?day=${day}`)).json();
    if (j.source === 'weatherlink') return j;
    if (j.source === 'error') throw new Error(j.error);
  } catch (e) {
    if (e.message && !/fetch|JSON/i.test(e.message)) throw e;
  }
  return buildDay(day);
}

function kindFor(s) {
  if (!s?.points) return null;
  if (s.rain >= 0.4) return s.gustMax > 55 ? 'storm' : 'rain';
  if (s.humAvg > 82) return 'overcast';
  if (s.tMax - s.tMin < 6) return 'cloud';
  return 'sun';
}
const KIND_LABEL = { sun: 'בהיר', cloud: 'מעונן חלקית', overcast: 'מעונן', rain: 'גשום', storm: 'סוער' };

// ===== שבוע =====
async function renderWeek() {
  const start = addDays(end, -6);
  $('week-title').textContent = `השבוע ${dmy(start)} – ${dmy(end)}`;
  $('next-week').disabled = end >= TODAY;
  $('this-week').disabled = end === TODAY;
  $('week-days').innerHTML = Array.from({ length: 7 }, () => '<li class="card h-44 animate-pulse" aria-hidden="true"></li>').join('');
  $('week-status').textContent = 'טוען את נתוני השבוע…';

  let data;
  try {
    data = await fetchWeek(end);
  } catch (e) {
    $('week-days').innerHTML = `<li class="card col-span-full" role="alert">לא הצלחנו לטעון את נתוני השבוע: ${e.message}</li>`;
    return;
  }
  $('hist-badge').hidden = data.source !== 'demo';

  $('week-days').innerHTML = data.days.map(({ day, summary: s }) => {
    const kind = kindFor(s);
    const pressed = day === sel;
    return `<li><button type="button" data-day="${day}" aria-pressed="${pressed}"
      class="metric tone-wind w-full text-center ${pressed ? 'ring-4 ring-[var(--accent)]' : ''}">
      <span class="block font-display font-bold">${day === TODAY ? 'היום' : WEEKDAY.format(noon(day))}</span>
      <span class="block text-sm text-ink-muted">${dmy(day)}</span>
      ${kind ? `<span class="mx-auto mbs-2 block h-14 w-14 rounded-xl p-0.5" style="background:linear-gradient(135deg,#1e3a8a,#4338ca)">${heroArt(kind)}</span>
      <span class="mbs-1 block text-sm font-medium">${KIND_LABEL[kind]}</span>
      <span class="num mbs-1 block font-display text-xl font-bold"><span class="sr-only">מקסימום </span>${f.n(s.tMax, 0)}° <span class="text-sm font-medium text-ink-muted"><span aria-hidden="true">/</span><span class="sr-only">, מינימום </span>${f.n(s.tMin, 0)}°</span></span>
      <span class="num block text-sm" style="color:var(--c-rain)"><span aria-hidden="true">💧</span> ${s.rain ? f.mm(s.rain) : 'ללא גשם'}</span>`
      : '<span class="mbs-6 block text-sm text-ink-muted">אין נתונים</span>'}
    </button></li>`;
  }).join('');
  $('week-status').textContent = `נטענו נתוני השבוע ${dmy(start)} – ${dmy(end)}`;

  const has = (s) => s?.points;
  $('week-table').innerHTML = `
    <caption class="sr-only">סיכום יומי לשבוע ${dmy(start)} – ${dmy(end)}</caption>
    <thead><tr class="text-ink-muted">${['יום', 'תאריך', 'מקס׳ °C', 'מינ׳ °C', 'גשם מ״מ', 'משב מרבי קמ״ש', 'לחות ממוצעת', 'לחץ hPa'].map((h) => `<th scope="col" class="p-2 text-start">${h}</th>`).join('')}</tr></thead>
    <tbody>${data.days.map(({ day, summary: s }) => `<tr class="border-bs border-line">
      <th scope="row" class="p-2 text-start">${WEEKDAY_SHORT.format(noon(day))}</th><td class="p-2 num">${dm(day)}</td>
      ${has(s) ? `<td class="p-2 num">${f.n(s.tMax)}</td><td class="p-2 num">${f.n(s.tMin)}</td><td class="p-2 num">${f.n(s.rain)}</td>
      <td class="p-2 num">${f.n(s.gustMax, 0)}</td><td class="p-2 num">${f.pct(s.humAvg)}</td><td class="p-2 num"><span dir="ltr">${f.n(s.pMin, 0)}–${f.n(s.pMax, 0)}</span></td>`
      : '<td class="p-2 text-ink-muted" colspan="6">אין נתונים</td>'}</tr>`).join('')}</tbody>`;
}

// ===== יום =====
async function renderDay(focus = false) {
  $('day-title').textContent = `${sel === TODAY ? 'היום, ' : ''}${WEEKDAY.format(noon(sel))} ${dmy(sel)}`;
  $('day-error').hidden = true;
  $('day-tiles').innerHTML = '';
  $('day-charts').innerHTML = '<div class="card h-64 animate-pulse lg:col-span-2" aria-hidden="true"></div>';
  if (focus) $('day-title').focus();
  let d;
  try {
    d = await fetchDay(sel);
  } catch (e) {
    $('day-charts').innerHTML = '';
    $('day-error').hidden = false;
    $('day-error').textContent = /401|403/.test(e.message)
      ? 'נתוני היסטוריה דורשים מנוי WeatherLink Pro.'
      : `לא הצלחנו לטעון את היום: ${e.message}`;
    return;
  }
  lastDay = d;
  const s = d.summary;
  if (!s?.points) {
    $('day-charts').innerHTML = '<p class="card lg:col-span-2">אין נתונים מהתחנה ליום הזה.</p>';
    return;
  }
  const tile = (tone, label, value) => `<li class="metric ${tone}"><p class="text-sm text-ink-muted">${label}</p><p class="num font-display text-2xl font-bold">${value}</p></li>`;
  $('day-tiles').innerHTML =
    tile('tone-temp', 'מקסימום', f.deg(s.tMax)) +
    tile('tone-wind', 'מינימום', f.deg(s.tMin)) +
    tile('tone-rain', 'גשם', f.mm(s.rain)) +
    tile('tone-wind', 'משב מרבי', f.kmh(s.gustMax)) +
    tile('tone-hum', 'לחות ממוצעת', f.pct(s.humAvg)) +
    tile('tone-bar', 'לחץ (hPa)', `<span dir="ltr" class="text-xl">${f.n(s.pMin, 0)}–${f.n(s.pMax, 0)}</span>`);
  renderCharts();
}

function renderCharts() {
  if (!lastDay?.history?.length) return;
  const hist = lastDay.history;
  const box = $('day-charts');
  box.innerHTML = '';
  const css = getComputedStyle(document.documentElement);
  const color = (v) => css.getPropertyValue(v).trim();
  const add = (cfg) => {
    if (!hist.some((h) => cfg.series.some((x) => h[x.key] != null))) return;
    const host = document.createElement('section');
    box.appendChild(host);
    lineChart(host, { data: hist, ...cfg });
  };
  add({ title: 'טמפרטורה', unit: '°C', area: true, series: [{ key: 'temp', label: 'טמפרטורה', color: color('--c-temp') }] });
  add({ title: 'לחות יחסית', unit: '%', digits: 0, area: true, series: [{ key: 'hum', label: 'לחות', color: color('--c-hum') }] });
  add({
    title: 'רוח ומשבים', unit: 'קמ״ש', digits: 0,
    series: [{ key: 'wind', label: 'רוח ממוצעת', color: color('--series-1') }, { key: 'gust', label: 'משב', color: color('--series-2') }],
  });
  add({ title: 'לחץ ברומטרי', unit: 'hPa', area: true, series: [{ key: 'pressure', label: 'לחץ', color: color('--c-bar') }] });
}

// ===== אירועים =====
function go({ newEnd = end, newSel = sel, focusDay = false } = {}) {
  const weekChanged = newEnd !== end;
  end = newEnd > TODAY ? TODAY : newEnd;
  sel = newSel > end ? end : newSel;
  syncUrl();
  $('date-in').value = sel;
  if (weekChanged) renderWeek(); else markSelected();
  renderDay(focusDay);
}
function markSelected() {
  document.querySelectorAll('#week-days [data-day]').forEach((b) => {
    const on = b.dataset.day === sel;
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('ring-4', on);
    b.classList.toggle('ring-[var(--accent)]', on);
  });
}

$('week-days').addEventListener('click', (e) => {
  const b = e.target.closest('[data-day]');
  if (b) go({ newSel: b.dataset.day, focusDay: true });
});
$('prev-week').addEventListener('click', () => { const e = addDays(end, -7); go({ newEnd: e, newSel: e }); });
$('next-week').addEventListener('click', () => { const e = addDays(end, 7); go({ newEnd: e, newSel: e > TODAY ? TODAY : e }); });
$('this-week').addEventListener('click', () => go({ newEnd: TODAY, newSel: TODAY }));
$('date-in').max = TODAY;
$('date-in').value = sel;
$('date-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('date-in').value;
  if (!valid(v)) return;
  // השבוע מסתיים ביום שנבחר + עד 3 ימים אחריו, כדי שהיום יופיע באמצע
  const e2 = addDays(v, 3) > TODAY ? TODAY : addDays(v, 3);
  go({ newEnd: e2, newSel: v, focusDay: true });
});

initShell({ onThemeChange: renderCharts });
renderWeek();
renderDay();
