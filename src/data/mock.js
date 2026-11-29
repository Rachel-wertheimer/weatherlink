// נתוני דמו: יום חורף ישראלי טיפוסי (חזית קרה, ממטרים בבוקר).
// אותו מבנה בדיוק כמו התשובה של /api/weather, כך שהמעבר לנתונים אמיתיים שקוף.

const STEP = 15 * 60 * 1000; // רשומה כל 15 דקות
const HOURS = 24;

// מחולל פסאודו-אקראי קבוע כדי שהדמו ייראה אותו דבר בכל טעינה
function rng(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function buildMock(now = Date.now()) {
  const rand = rng(20261129);
  const end = Math.floor(now / STEP) * STEP;
  const history = [];
  let rainAcc = 0;

  for (let t = end - HOURS * 3600e3; t <= end; t += STEP) {
    const d = new Date(t);
    const h = d.getHours() + d.getMinutes() / 60;
    // טמפ': מינימום סביב 05:30, מקסימום סביב 13:30
    const temp = 12.5 + 4.2 * Math.sin(((h - 7.5) / 24) * 2 * Math.PI) + (rand() - 0.5) * 0.4;
    const hum = Math.min(98, 74 - (temp - 12.5) * 4.5 + (rand() - 0.5) * 3);
    const showers = h > 4 && h < 8.5; // ממטרים בבוקר
    const wind = 9 + 7 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + (showers ? 8 : 0) + rand() * 4;
    const gust = wind * (1.45 + rand() * 0.35);
    const pressure = 1013.5 - ((t - (end - HOURS * 3600e3)) / (HOURS * 3600e3)) * 5.2 + (rand() - 0.5) * 0.3;
    const rain = showers ? Math.round(rand() * 1.4 * 5) / 5 : 0;
    rainAcc += rain;
    history.push({ t, temp, hum, wind, gust, pressure, rain });
  }

  const last = history.at(-1);
  return {
    source: 'demo',
    stationName: 'התחנה שלי (דמו)',
    current: {
      ts: Math.floor(end / 1000),
      temp: last.temp,
      hum: last.hum,
      dewPoint: last.temp - (100 - last.hum) / 5,
      heatIndex: last.temp,
      windChill: last.temp - 1.6,
      thsw: last.temp - 0.8,
      wind: last.wind,
      windAvg10: last.wind * 0.9,
      gust: last.gust,
      windDir: 255, // מערב-דרום-מערב, טיפוסי לחזית
      pressure: last.pressure,
      pressureTrend: -1.9,
      rainRate: 0,
      rainDay: rainAcc * 0.4,
      rainStorm: rainAcc,
      rainMonth: 38.6,
      rainYear: 61.2,
      solar: 214,
      uv: 1.8,
    },
    history,
  };
}

// ===== דמו להיסטוריה: יום שלם לפי תאריך (קבוע לכל תאריך, שונה בין ימים) =====
import { summarize, israelDate, israelMidnight } from './summary.js';
export { summarize };

export function buildDay(day) {
  // גיבוב FNV-1a של התאריך → זרע שונה לגמרי בין ימים סמוכים
  let hsh = 2166136261;
  for (const ch of day) hsh = Math.imul(hsh ^ ch.charCodeAt(0), 16777619) >>> 0;
  const seed = (hsh % 2147483646) + 1;
  const rand = rng(seed);
  for (let i = 0; i < 5; i++) rand(); // ערבוב ראשוני
  const base = 11 + rand() * 8;          // טמפ' ממוצעת 11–19
  const amp = 2.5 + rand() * 4;          // משרעת יומית
  const rainy = rand() < 0.4;
  const rainStart = 2 + rand() * 16, rainLen = 1.5 + rand() * 4;
  const windBase = 6 + rand() * 12;
  const p0 = 1008 + rand() * 12, pDrift = (rand() - 0.5) * 8;

  const start = israelMidnight(day);
  const end = Math.min(start + 24 * 3600e3 - STEP, Date.now());
  const history = [];
  for (let t = start; t <= end; t += STEP) {
    const h = (t - start) / 3600e3;
    const raining = rainy && h >= rainStart && h <= rainStart + rainLen;
    const temp = base + amp * Math.sin(((h - 8) / 24) * 2 * Math.PI) - (raining ? 1.5 : 0) + (rand() - 0.5) * 0.4;
    const hum = Math.max(25, Math.min(99, 70 - (temp - base) * 5 + (raining ? 18 : 0) + (rand() - 0.5) * 4));
    const wind = Math.max(0, windBase + 5 * Math.sin(((h - 10) / 24) * 2 * Math.PI) + (raining ? 9 : 0) + rand() * 4);
    const gust = wind * (1.4 + rand() * 0.4);
    const pressure = p0 + pDrift * (h / 24) + (rand() - 0.5) * 0.3;
    const rain = raining ? Math.round(rand() * 2.2 * 5) / 5 : 0;
    history.push({ t, temp, hum, wind, gust, pressure, rain });
  }
  return { source: 'demo', day, history, summary: summarize(history) };
}

export function buildWeek(endDay) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(`${endDay}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    const day = d.toISOString().slice(0, 10);
    days.push({ day, summary: day > israelDate() ? summarize([]) : buildDay(day).summary });
  }
  return { source: 'demo', days };
}
