// פונקציית שרת (Vercel Serverless / Vite dev middleware)
// מושכת נתונים מ-WeatherLink API v2, ממירה ליחידות מטריות ומחזירה JSON אחיד לדפדפן.
// המפתחות (API key + secret) נשארים כאן בצד השרת ולא נחשפים לגולש.

import { summarize, israelDate, israelMidnight, addDays } from '../src/data/summary.js';
import { getIms } from './ims.js';

const API = 'https://api.weatherlink.com/v2';
const DAY = 24 * 60 * 60;

const f2c = (f) => (f == null ? null : ((f - 32) * 5) / 9);
const mph2kmh = (v) => (v == null ? null : v * 1.609344);
const inhg2hpa = (v) => (v == null ? null : v * 33.8639);
const in2mm = (v) => (v == null ? null : v * 25.4);

/** מחזיר את הערך הראשון שאינו null מתוך רשימת שמות שדות חלופיים */
function pick(obj, keys) {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return null;
}

/** ערך גשם: מעדיף שדה ב-מ"מ, אחרת ממיר מאינץ' */
function rain(obj, mmKeys, inKeys) {
  const mm = pick(obj, mmKeys);
  return mm != null ? mm : in2mm(pick(obj, inKeys));
}

/** מאחד את כל רשומות הסנסורים לאובייקט שטוח אחד; סנסור הרוח/טמפ' החיצונית קודם */
function flattenCurrent(sensors = []) {
  const recs = sensors.flatMap((s) => s.data || []);
  recs.sort((a, b) => score(b) - score(a));
  const out = {};
  for (const r of recs) {
    for (const [k, v] of Object.entries(r)) {
      if (out[k] === undefined || out[k] === null) out[k] = v;
    }
  }
  return out;
}
function score(r) {
  return ('wind_speed_last' in r || 'wind_speed' in r ? 2 : 0) + ('temp' in r || 'temp_out' in r ? 1 : 0);
}

function normalizeCurrent(d) {
  return {
    ts: pick(d, ['ts']),
    temp: f2c(pick(d, ['temp', 'temp_out'])),
    hum: pick(d, ['hum', 'hum_out']),
    dewPoint: f2c(pick(d, ['dew_point'])),
    heatIndex: f2c(pick(d, ['heat_index'])),
    windChill: f2c(pick(d, ['wind_chill'])),
    thsw: f2c(pick(d, ['thsw_index'])),
    wind: mph2kmh(pick(d, ['wind_speed_last', 'wind_speed'])),
    windAvg10: mph2kmh(pick(d, ['wind_speed_avg_last_10_min', 'wind_speed_10_min_avg'])),
    gust: mph2kmh(pick(d, ['wind_speed_hi_last_10_min', 'wind_gust_10_min'])),
    windDir: pick(d, ['wind_dir_last', 'wind_dir_scalar_avg_last_10_min', 'wind_dir']),
    pressure: inhg2hpa(pick(d, ['bar_sea_level', 'bar'])),
    pressureTrend: inhg2hpa(pick(d, ['bar_trend'])), // hPa / 3 שעות
    rainRate: rain(d, ['rain_rate_last_mm'], ['rain_rate_last_in', 'rain_rate_in']),
    rainDay: rain(d, ['rainfall_daily_mm'], ['rainfall_daily_in', 'rain_day_in']),
    rainStorm: rain(d, ['rain_storm_current_mm', 'rain_storm_mm'], ['rain_storm_current_in', 'rain_storm_in']),
    rainMonth: rain(d, ['rainfall_monthly_mm'], ['rainfall_monthly_in', 'rain_month_in']),
    rainYear: rain(d, ['rainfall_year_mm'], ['rainfall_year_in', 'rain_year_in']),
    solar: pick(d, ['solar_rad']),
    uv: pick(d, ['uv_index', 'uv']),
  };
}

/** היסטוריה: מאחד רשומות ארכיון מכל הסנסורים לפי חותמת זמן */
function normalizeHistory(sensors = []) {
  const byTs = new Map();
  for (const s of sensors) {
    for (const r of s.data || []) {
      if (!r.ts) continue;
      byTs.set(r.ts, { ...r, ...byTs.get(r.ts) });
    }
  }
  return [...byTs.values()]
    .sort((a, b) => a.ts - b.ts)
    .map((r) => ({
      t: r.ts * 1000,
      temp: f2c(pick(r, ['temp_last', 'temp_avg', 'temp_out'])),
      hum: pick(r, ['hum_last', 'hum_out']),
      wind: mph2kmh(pick(r, ['wind_speed_avg', 'wind_speed'])),
      gust: mph2kmh(pick(r, ['wind_speed_hi'])),
      pressure: inhg2hpa(pick(r, ['bar_sea_level', 'bar'])),
      rain: rain(r, ['rainfall_mm'], ['rainfall_in']),
    }))
    .filter((r) => r.temp != null || r.pressure != null);
}

async function wl(path, params, secret) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const r = await fetch(url, { headers: { 'X-Api-Secret': secret } });
  if (!r.ok) throw new Error(`WeatherLink ${path} → HTTP ${r.status}`);
  return r.json();
}

let stationNameCache = null;

// מטמון לימים שעברו (הנתונים שלהם לא משתנים); היום – מטמון של 5 דקות
const dayCache = new Map();
async function dayHistory(stationId, day, key, secret) {
  const today = israelDate();
  if (day > today) return [];
  const hit = dayCache.get(day);
  if (hit && (day < today || Date.now() - hit.at < 5 * 60e3)) return hit.data;
  const start = Math.floor(israelMidnight(day) / 1000);
  const end = Math.min(start + DAY, Math.floor(Date.now() / 1000));
  const r = await wl(`/historic/${stationId}`, { 'api-key': key, 'start-timestamp': start, 'end-timestamp': end }, secret);
  const data = normalizeHistory(r.sensors);
  dayCache.set(day, { at: Date.now(), data });
  if (dayCache.size > 400) dayCache.delete(dayCache.keys().next().value);
  return data;
}

export default async function handler(req, res) {
  const key = process.env.WEATHERLINK_API_KEY;
  const secret = process.env.WEATHERLINK_API_SECRET;
  const stationId = process.env.WEATHERLINK_STATION_ID;

  // אין מפתחות WeatherLink → נתוני אמת מהתחנה הקרובה של שמ״י; אם גם זה לא זמין – דמו בדפדפן.
  // (להיסטוריה של ימים קודמים אין מקור ציבורי בשמ״י, לכן ?day/?week נשארים בדמו)
  if (!key || !secret) {
    if (req.query?.day || req.query?.week) return res.status(200).json({ source: 'demo' });
    try {
      const ims = await getIms();
      res.setHeader?.('Cache-Control', 'public, max-age=120');
      return res.status(200).json({
        source: 'ims',
        stationName: ims.station ? `שמ״י – ${ims.station.name}` : `שמ״י – ${ims.location.name}`,
        current: ims.current,
        history: [],
        next24: ims.next24,
        location: ims.location,
        today: ims.days?.[0] ? { min: ims.days[0].min, max: ims.days[0].max } : null,
        credit: ims.credit,
      });
    } catch (e) {
      return res.status(200).json({ source: 'demo', error: String(e.message || e) });
    }
  }

  try {
    // עזר לפיתוח בלבד: רשימת התחנות בחשבון כדי למצוא את ה-station_id
    if (req.query?.stations && process.env.NODE_ENV !== 'production') {
      const s = await wl('/stations', { 'api-key': key }, secret);
      return res.status(200).json(
        s.stations.map((x) => ({ station_id: x.station_id, station_id_uuid: x.station_id_uuid, name: x.station_name, city: x.city }))
      );
    }
    if (!stationId) return res.status(200).json({ source: 'demo', error: 'חסר WEATHERLINK_STATION_ID' });

    // ===== היסטוריה: יום בודד (?day=YYYY-MM-DD) או שבוע (?week=YYYY-MM-DD – 7 ימים שמסתיימים בתאריך) =====
    const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    if (isDay(req.query?.day)) {
      const history = await dayHistory(stationId, req.query.day, key, secret);
      return res.status(200).json({ source: 'weatherlink', day: req.query.day, history, summary: summarize(history) });
    }
    if (isDay(req.query?.week)) {
      const days = Array.from({ length: 7 }, (_, i) => addDays(req.query.week, i - 6));
      const out = [];
      for (const d of days) { // ברצף – לא להעמיס על ה-API של WeatherLink
        const h = await dayHistory(stationId, d, key, secret).catch(() => []);
        out.push({ day: d, summary: summarize(h) });
      }
      return res.status(200).json({ source: 'weatherlink', days: out });
    }

    const now = Math.floor(Date.now() / 1000);
    const [cur, hist, st] = await Promise.all([
      wl(`/current/${stationId}`, { 'api-key': key }, secret),
      // היסטוריה זמינה רק במנוי Pro – אם נכשל, ממשיכים בלי גרפים
      wl(`/historic/${stationId}`, { 'api-key': key, 'start-timestamp': now - DAY, 'end-timestamp': now }, secret).catch(() => null),
      stationNameCache ? null : wl(`/stations/${stationId}`, { 'api-key': key }, secret).catch(() => null),
    ]);
    if (st?.stations?.[0]) stationNameCache = st.stations[0].station_name;

    res.setHeader?.('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
    return res.status(200).json({
      source: 'weatherlink',
      stationName: stationNameCache,
      current: normalizeCurrent(flattenCurrent(cur.sensors)),
      history: hist ? normalizeHistory(hist.sensors) : [],
    });
  } catch (err) {
    return res.status(502).json({ source: 'error', error: String(err.message || err) });
  }
}
