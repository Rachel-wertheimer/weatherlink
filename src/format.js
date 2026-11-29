// פורמטים ישראליים: יום-חודש-שנה, שעון 24 שעות, אזור זמן ישראל, יחידות מטריות
const TZ = 'Asia/Jerusalem';

const nf = (digits) => new Intl.NumberFormat('he-IL', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const NF0 = nf(0), NF1 = nf(1);

export const n = (v, d = 1) => (v == null || Number.isNaN(v) ? '—' : (d === 0 ? NF0 : d === 1 ? NF1 : nf(d)).format(v));
export const deg = (v, digits = 1) => (v == null ? '—' : `⁦${n(v, digits)}°⁩`);
export const kmh = (v) => (v == null ? '—' : `${n(v, 0)} קמ״ש`);
export const mm = (v) => (v == null ? '—' : `${n(v)} מ״מ`);
export const hpa = (v) => (v == null ? '—' : `${n(v)} hPa`);
export const pct = (v) => (v == null ? '—' : `${n(v, 0)}%`);

export const time = (t) =>
  new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(t);

export const dateTime = (t) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ })
      .formatToParts(t).map((x) => [x.type, x.value])
  );
  return `${p.day}.${p.month}.${p.year}, ${time(t)}`;
};

const DIRS = ['צפון', 'צפון-צפון-מזרח', 'צפון-מזרח', 'מזרח-צפון-מזרח', 'מזרח', 'מזרח-דרום-מזרח', 'דרום-מזרח', 'דרום-דרום-מזרח',
  'דרום', 'דרום-דרום-מערב', 'דרום-מערב', 'מערב-דרום-מערב', 'מערב', 'מערב-צפון-מערב', 'צפון-מערב', 'צפון-צפון-מערב'];
export const dirName = (d) => (d == null ? '—' : DIRS[Math.round(d / 22.5) % 16]);

/** תיאור מילולי של מצב מזג האוויר מתוך נתוני התחנה (אין לתחנה חיישן עננות – זו הערכה) */
export function describe(c) {
  if (c.condition) return c.condition; // תיאור רשמי של שמ״י
  if (c.rainRate > 4) return 'גשם חזק';
  if (c.rainRate > 0.2) return 'גשום';
  if (c.rainRate > 0) return 'טפטוף';
  if (c.gust > 50) return 'סוער';
  if (c.wind > 25) return 'רוח ערה';
  if (c.temp != null && c.temp >= 32) return 'חם מאוד';
  if (c.temp != null && c.temp <= 5) return 'קר מאוד';
  if (c.solar != null && c.solar > 600) return 'בהיר ושמשי';
  if (c.hum > 90) return 'לח ומעונן';
  if (c.temp != null && c.temp <= 12) return 'קריר';
  return 'נעים';
}

export function feelsLike(c) {
  if (c.feelsLike != null) return c.feelsLike;
  if (c.thsw != null && c.solar > 50) return c.thsw;
  if (c.temp != null && c.temp >= 27 && c.heatIndex != null) return c.heatIndex;
  if (c.temp != null && c.temp <= 10 && c.windChill != null) return c.windChill;
  return c.temp;
}

export function trendText(v) {
  if (v == null) return '—';
  if (v <= -1.5) return 'יורד במהירות';
  if (v < -0.4) return 'יורד';
  if (v >= 1.5) return 'עולה במהירות';
  if (v > 0.4) return 'עולה';
  return 'יציב';
}

export function uvText(v) {
  if (v == null) return '';
  if (v < 3) return 'נמוך';
  if (v < 6) return 'בינוני';
  if (v < 8) return 'גבוה';
  if (v < 11) return 'גבוה מאוד';
  return 'קיצוני';
}
