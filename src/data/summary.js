// סיכום יומי מתוך רשומות היסטוריה – משותף לשרת (api/weather.js) ולדמו בדפדפן
export function summarize(history = []) {
  const vals = (k) => history.map((h) => h[k]).filter((v) => v != null && !Number.isNaN(v));
  const max = (a) => (a.length ? Math.max(...a) : null);
  const min = (a) => (a.length ? Math.min(...a) : null);
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  const t = vals('temp'), h = vals('hum'), w = vals('wind'), g = vals('gust'), p = vals('pressure'), r = vals('rain');
  return {
    tMax: max(t), tMin: min(t), tAvg: avg(t),
    humAvg: avg(h), humMax: max(h), humMin: min(h),
    windAvg: avg(w), gustMax: max(g.length ? g : w),
    pMax: max(p), pMin: min(p),
    rain: r.length ? r.reduce((s, v) => s + v, 0) : null,
    points: history.length,
  };
}

/** תאריך YYYY-MM-DD לפי שעון ישראל */
export function israelDate(ts = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** חותמת הזמן של חצות בישראל בתאריך נתון (מתחשב בשעון קיץ) */
export function israelMidnight(day) {
  const guess = Date.parse(`${day}T00:00:00Z`);
  const offset = (ts) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ts;
  };
  let ts = guess - offset(guess);
  ts = guess - offset(ts); // תיקון שני סביב מעבר שעון
  return ts;
}

export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
