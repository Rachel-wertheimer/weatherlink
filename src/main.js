import './style.css';
import { buildMock } from './data/mock.js';
import { lineChart, compass } from './charts.js';
import { mountA11yWidget } from './a11y-widget.js';
import * as f from './format.js';

const REFRESH_MS = 60_000; // רענון אוטומטי כל דקה
const $ = (id) => document.getElementById(id);

async function getData() {
  try {
    const r = await fetch('/api/weather', { cache: 'no-store' });
    const j = await r.json();
    if (j.source === 'weatherlink') {
      if (!j.history?.length) j.historyMissing = true;
      return j;
    }
    if (j.error) console.warn('WeatherLink:', j.error);
  } catch (e) {
    console.info('אין שרת API – עוברים למצב דמו');
  }
  return buildMock();
}

const row = (label, value) =>
  `<div class="flex justify-between gap-3"><dt class="text-ink-muted">${label}</dt><dd class="num font-bold">${value}</dd></div>`;

function render(d) {
  const c = d.current;
  const hist = d.history || [];
  const temps = hist.map((h) => h.temp).filter((v) => v != null);
  const ts = c.ts ? c.ts * 1000 : Date.now();

  $('station-name').textContent = d.stationName || 'התחנה שלי';
  $('source-badge').classList.toggle('hidden', d.source !== 'demo');

  $('hero-temp').textContent = c.temp == null ? '--°' : `${f.n(c.temp)}°`;
  $('hero-cond').textContent = f.describe(c);
  $('hero-feels').textContent = f.deg(f.feelsLike(c));
  $('hero-max').textContent = temps.length ? f.deg(Math.max(...temps)) : '—';
  $('hero-min').textContent = temps.length ? f.deg(Math.min(...temps)) : '—';
  $('updated').textContent = `עדכון אחרון: ${f.dateTime(ts)}`;

  $('q-hum').textContent = f.pct(c.hum);
  $('q-wind').textContent = f.kmh(c.wind);
  $('q-rain').textContent = f.mm(c.rainDay);
  $('q-bar').textContent = c.pressure == null ? '—' : f.n(c.pressure, 0);

  $('list-temp').innerHTML =
    row('טמפרטורה', f.deg(c.temp)) +
    row('נקודת טל', f.deg(c.dewPoint)) +
    row('מדד חום', f.deg(c.heatIndex)) +
    row('צינת רוח', f.deg(c.windChill)) +
    row('THSW (מורגש בשמש)', f.deg(c.thsw));

  const dirLabel = `${f.dirName(c.windDir)}${c.windDir != null ? ` (${f.n(c.windDir, 0)}°)` : ''}`;
  compass($('compass'), c.windDir, `כיוון הרוח: ${dirLabel}`);
  $('list-wind').innerHTML =
    row('מהירות', f.kmh(c.wind)) +
    row('ממוצע 10 ד׳', f.kmh(c.windAvg10)) +
    row('משב מרבי 10 ד׳', f.kmh(c.gust)) +
    row('כיוון', dirLabel);

  $('list-bar').innerHTML =
    row('לחץ ברומטרי', f.hpa(c.pressure)) +
    row('מגמה 3 ש׳',`${f.trendText(c.pressureTrend)}${c.pressureTrend != null ? ` (${c.pressureTrend > 0 ? '+' : ''}${f.n(c.pressureTrend)})` : ''}`) +
    row('לחות יחסית', f.pct(c.hum));

  $('list-sun').innerHTML =
    row('קרינת שמש', c.solar == null ? '—' : `${f.n(c.solar, 0)} W/m²`) +
    row('מדד UV', c.uv == null ? '—' : `${f.n(c.uv)} – ${f.uvText(c.uv)}`);

  const rainItems = [
    ['עוצמה כעת', c.rainRate == null ? '—' : `${f.n(c.rainRate)} מ״מ/ש׳`],
    ['היום', f.mm(c.rainDay)],
    ['באירוע הנוכחי', f.mm(c.rainStorm)],
    ['החודש', f.mm(c.rainMonth)],
    ['מתחילת השנה', f.mm(c.rainYear)],
  ];
  $('rain-list').innerHTML = rainItems
    .map(([l, v]) => `<li class="card"><p class="text-sm text-ink-muted">${l}</p><p class="num text-2xl font-bold">${v}</p></li>`)
    .join('');

  renderCharts(hist);
}

let lastHist = [];
function renderCharts(hist) {
  lastHist = hist;
  const box = $('charts');
  $('no-history').classList.toggle('hidden', hist.length > 0);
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
  add({ title: 'טמפרטורה', unit: '°C', series: [{ key: 'temp', label: 'טמפרטורה', color: color('--series-1') }] });
  add({ title: 'לחות יחסית', unit: '%', digits: 0, series: [{ key: 'hum', label: 'לחות', color: color('--series-1') }] });
  add({
    title: 'רוח ומשבים', unit: 'קמ״ש', digits: 0,
    series: [
      { key: 'wind', label: 'רוח ממוצעת', color: color('--series-1') },
      { key: 'gust', label: 'משב', color: color('--series-2') },
    ],
  });
  add({ title: 'לחץ ברומטרי', unit: 'hPa', series: [{ key: 'pressure', label: 'לחץ', color: color('--series-1') }] });
}

async function refresh(announce = false) {
  const btn = $('refresh');
  btn.disabled = true;
  btn.textContent = 'מרענן…';
  const data = await getData();
  render(data);
  btn.disabled = false;
  btn.textContent = 'רענון';
  // הודעה לקורא מסך רק ברענון יזום, לא בכל דקה
  $('updated').setAttribute('aria-live', announce ? 'polite' : 'off');
}

function initTheme() {
  const btn = $('theme-toggle');
  const sync = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    btn.setAttribute('aria-pressed', String(dark));
  };
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
    sync();
    renderCharts(lastHist); // צבעי הסדרות מוחלפים לפי מצב
  });
  sync();
}

initTheme();
mountA11yWidget($('a11y-root'));
$('refresh').addEventListener('click', () => refresh(true));
refresh();
setInterval(() => document.visibilityState === 'visible' && refresh(), REFRESH_MS);
