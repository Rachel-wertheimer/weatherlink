// נתונים אמיתיים מהשירות המטאורולוגי הישראלי (שמ״י) – אותם מקורות שמשמשים את שרת ה-MCP של שמ״י,
// אבל בקריאה ישירה מהשרת שלנו (אתר לא יכול להריץ MCP).
// - city_portal/{lid}: תחזית 7 ימים + שעתית, תחנות מדידה קרובות עם תצפיות אמת, טבלת קודי מזג אוויר
// - warnings: אזהרות והתראות לפי אזור
// - locations_info: רשימת היישובים (לבחירה באזור הניהול)
// מטמון: נתוני יישוב 10 דק׳, אזהרות 5 דק׳, רשימת יישובים 24 שעות – כדי לא להעמיס על אתר שמ״י.
import { open, getSetting, serial } from './store.js';
import { israelMidnight, israelDate } from '../src/data/summary.js';

const BASE = 'https://ims.gov.il/he';
export const IMS_CREDIT = { name: 'השירות המטאורולוגי הישראלי', url: 'https://ims.gov.il' };

const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  try {
    const value = await fn();
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (e) {
    if (hit) return hit.value; // שמ״י לא זמין – מחזירים את הנתון האחרון שהיה
    throw e;
  }
}

async function imsGet(path) {
  const r = await fetch(BASE + path, {
    headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', Referer: 'https://ims.gov.il/he', 'User-Agent': 'Mozilla/5.0 (weather-site)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`IMS ${path} → HTTP ${r.status}`);
  const j = await r.json();
  return j.data;
}

/** "2026-11-29 12:00:00" (שעון ישראל) → חותמת זמן */
function localTs(s) {
  const [d, t = '00:00:00'] = String(s).split(' ');
  const [h, m] = t.split(':').map(Number);
  return israelMidnight(d) + (h * 3600 + m * 60) * 1000;
}
const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(+v) ? null : +v);

/** קוד מזג אוויר של שמ״י → סוג איור באתר */
export function kindOf(code) {
  const c = String(code);
  if (['1020', '1510'].includes(c)) return 'storm';
  if (['1140', '1560', '1080', '1060', '1070', '1520'].includes(c)) return 'rain';
  if (['1230', '1540', '1160'].includes(c)) return 'overcast';
  if (['1220', '1530', '1260', '1300', '1320', '1590'].includes(c)) return 'cloud';
  return 'sun'; // 1250 בהיר, 1270/1570 הביל/אביך, 1310/1580 חם
}

const PUBLIC_GROUPS = ['18', '56']; // הציבור הרחב, כבישים (בלי תעופה/ימאות/חקלאות)

export async function listLocations() {
  return cached('locations', 24 * 3600e3, async () => {
    const d = await imsGet('/locations_info');
    return Object.values(d).map((l) => ({ id: String(l.lid), name: l.name })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  });
}

let locCache = { at: 0, id: null };
export const resetLocationCache = () => { locCache = { at: 0, id: null }; };
/** היישוב שנבחר באזור הניהול → או IMS_LOCATION_ID → ירושלים */
export async function configuredLocation() {
  if (Date.now() - locCache.at < 60e3 && locCache.id) return locCache.id;
  let id = null;
  try { id = await serial(async () => getSetting(await open(), 'imsLocation', null)); } catch {}
  locCache = { at: Date.now(), id: String(id || process.env.IMS_LOCATION_ID || '1') };
  return locCache.id;
}

async function warningsFor(rid) {
  const data = await cached('warnings', 5 * 60e3, () => imsGet('/warnings')).catch(() => null);
  if (!data?.full_warnings_data || !rid) return [];
  const now = Date.now();
  const seen = new Set();
  const out = [];
  for (const day of Object.values(data.full_warnings_data)) {
    for (const w of Object.values(day[`r-${rid}`] || {})) {
      if (seen.has(w.alert_id) || !w.groups?.some((g) => PUBLIC_GROUPS.includes(String(g)))) continue;
      if (localTs(w.valid_to) < now) continue;
      seen.add(w.alert_id);
      out.push({ id: w.alert_id, severity: Number(w.severity_id), text: String(w.full_he || '').trim(), from: localTs(w.valid_from), to: localTs(w.valid_to) });
    }
  }
  return out.sort((a, b) => b.severity - a.severity || a.from - b.from);
}

/** כל הנתונים ליישוב, מנורמלים לפורמט של האתר */
export async function getIms(lid) {
  lid = String(lid || (await configuredLocation()));
  const P = await cached(`portal:${lid}`, 10 * 60e3, () => imsGet(`/city_portal/${encodeURIComponent(lid)}`));
  const loc = P.location_info || {};
  const codes = P.weather_codes || {};
  const desc = (c) => codes[c]?.desc || '';
  const now = Date.now();

  // תחזית יומית
  const days = Object.entries(P.forecast_data || {}).map(([date, d]) => ({
    date, code: String(d.daily?.weather_code || ''), desc: desc(d.daily?.weather_code), icon: kindOf(d.daily?.weather_code),
    min: num(d.daily?.minimum_temperature), max: num(d.daily?.maximum_temperature), uvMax: num(d.daily?.maximum_uvi),
    text: String(d.country?.description || '').trim(),
    // תחזית שעתית ליום (כל 3 שעות) – לפתיחת כרטיס היום
    hours: Object.values(d.hourly || {})
      .filter((h) => Number(h.hour) % 3 === 0)
      .map((h) => ({ hour: Number(h.hour), temp: num(h.temperature), kind: kindOf(h.weather_code), desc: desc(h.weather_code), rainChance: num(h.rain_chance), wind: num(h.wind_speed) })),
  }));

  // תחזית שעתית ל-24 השעות הקרובות
  const next24 = Object.values(P.forecast_data || {})
    .flatMap((d) => Object.values(d.hourly || {}))
    .map((h) => ({
      t: localTs(h.forecast_time), temp: num(h.precise_temperature) ?? num(h.temperature), hum: num(h.relative_humidity),
      wind: num(h.wind_speed), gust: num(h.gust_speed), rain: num(h.rain), rainChance: num(h.rain_chance), code: h.weather_code,
      kind: kindOf(h.weather_code), desc: desc(h.weather_code),
    }))
    .filter((h) => h.t >= now - 3600e3 && h.t <= now + 24 * 3600e3)
    .sort((a, b) => a.t - b.t);

  // תצפית אמת מהתחנה הקרובה ביותר שמודדת טמפרטורה
  const station = (loc.close_stations || []).find((s) => s.data?.some((x) => x.param_code === 'TT'));
  const obs = Object.fromEntries((station?.data || []).map((x) => [x.param_code, num(x.param_value)]));
  const a = P.analysis || {};
  const dirs = P.wind_directions || {};
  const current = {
    ts: Math.floor((station?.data?.[0]?.obs_time ? localTs(station.data[0].obs_time) : now) / 1000),
    temp: obs.TT ?? num(a.temperature),
    hum: obs.RH ?? num(a.relative_humidity),
    dewPoint: num(a.due_point_Temp),
    feelsLike: num(a.feels_like),
    windChill: num(a.wind_chill),
    heatIndex: null, thsw: null,
    wind: obs.FF ?? num(a.wind_speed), // קמ״ש
    windAvg10: null,
    gust: num(a.gust_speed),
    windDir: obs.DD ?? num(dirs[a.wind_direction_id]?.direction),
    pressure: null, pressureTrend: null,
    rainRate: null, rainDay: null, rainStorm: null, rainMonth: null, rainYear: null,
    solar: null,
    uv: num(a.u_v_index),
    rainChance: num(a.rain_chance),
    condition: desc(a.weather_code),
    code: String(a.weather_code || ''),
    kind: a.weather_code ? kindOf(a.weather_code) : null,
  };

  return {
    source: 'ims',
    location: { id: lid, name: loc.name || P.title, height: num(loc.height) },
    station: station ? { name: station.station_name, distanceKm: num(station.distance) } : null,
    current,
    days,
    next24,
    warnings: await warningsFor(loc.rid),
    credit: IMS_CREDIT,
    fetchedAt: now,
  };
}

export const todayIsrael = israelDate;

// GET /api/ims            → נתוני היישוב שנבחר
// GET /api/ims?lid=2      → יישוב מסוים
// GET /api/ims?action=locations → רשימת היישובים
export default async function handler(req, res) {
  try {
    const q = req.query || {};
    if (q.action === 'locations') return res.status(200).json({ locations: await listLocations() });
    const lid = q.lid && /^\d{1,5}$/.test(q.lid) ? q.lid : undefined;
    res.setHeader?.('Cache-Control', 'public, max-age=120');
    return res.status(200).json(await getIms(lid));
  } catch (err) {
    return res.status(200).json({ source: 'error', error: String(err.message || err) });
  }
}
