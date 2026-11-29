// הרשמה, התחברות, התנתקות, הצטרפות/הסרה מרשימת התפוצה.
// מנהל: מי שנרשם/מתחבר עם הכתובת שב-ADMIN_EMAIL מקבל role=admin (אפשר גם לשנות בעמודת role באקסל).
import { open, save, readSheet, addRow, updateRow, newId, serial } from './store.js';
import { readBody, isJson, esc } from './http.js';
import { hashPassword, verifyPassword, setSession, clearSession, currentUser, publicUser, checkUnsubscribe } from './session.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const adminEmail = () => String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();

// הגנה מניחוש סיסמאות: עד 8 ניסיונות כושלים ל-15 דקות לכל מייל
const fails = new Map();
function checkLock(email) {
  const f = fails.get(email);
  if (f && f.count >= 8 && Date.now() - f.first < 15 * 60e3) throw new Error('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות');
}
function addFail(email) {
  const f = fails.get(email);
  if (!f || Date.now() - f.first > 15 * 60e3) fails.set(email, { count: 1, first: Date.now() });
  else f.count++;
}

async function register(req, res, b) {
  const name = String(b.name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  if (name.length < 2 || name.length > 40) throw new Error('נא למלא שם (2–40 תווים)');
  if (!EMAIL_RE.test(email) || email.length > 120) throw new Error('כתובת המייל לא תקינה');
  if (password.length < 8) throw new Error('הסיסמה צריכה להכיל לפחות 8 תווים');
  if (password.length > 200) throw new Error('הסיסמה ארוכה מדי');
  const wb = await open();
  if (readSheet(wb, 'Users').some((u) => String(u.email).toLowerCase() === email)) throw new Error('כבר קיים חשבון עם המייל הזה – אפשר להתחבר');
  const id = newId();
  const now = new Date();
  const user = {
    id, createdAt: now, name, email, passwordHash: await hashPassword(password),
    role: email === adminEmail() ? 'admin' : 'user', subscribed: !!b.subscribe, lastLogin: now,
  };
  addRow(wb, 'Users', user);
  await save(wb);
  setSession(req, res, id);
  return { ok: true, user: publicUser(user) };
}

async function login(req, res, b) {
  const email = String(b.email || '').trim().toLowerCase();
  checkLock(email);
  const wb = await open();
  const u = readSheet(wb, 'Users').find((x) => String(x.email).toLowerCase() === email);
  if (!u || !(await verifyPassword(String(b.password || ''), u.passwordHash))) {
    addFail(email);
    throw new Error('המייל או הסיסמה שגויים');
  }
  fails.delete(email);
  const role = email === adminEmail() ? 'admin' : u.role || 'user';
  updateRow(wb, 'Users', u._row, { lastLogin: new Date(), role });
  await save(wb);
  setSession(req, res, u.id);
  return { ok: true, user: publicUser({ ...u, role }) };
}

async function setSubscription(req, b) {
  const wb = await open();
  const me = await currentUser(req, wb);
  if (!me) throw new Error('צריך להתחבר');
  const u = readSheet(wb, 'Users').find((x) => String(x.id) === me.id);
  updateRow(wb, 'Users', u._row, { subscribed: !!b.subscribed });
  await save(wb);
  return { ok: true, user: { ...me, subscribed: !!b.subscribed } };
}

async function unsubscribe(q) {
  const email = String(q.e || '').toLowerCase();
  if (!checkUnsubscribe(email, q.t)) return { ok: false };
  const wb = await open();
  const u = readSheet(wb, 'Users').find((x) => String(x.email).toLowerCase() === email);
  if (u) { updateRow(wb, 'Users', u._row, { subscribed: false }); await save(wb); }
  return { ok: true };
}

const page = (title, text) => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="font-family:Arial,sans-serif;background:#f4f6fb;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0">
<main style="background:#fff;border-radius:16px;padding:32px;max-width:28rem;box-shadow:0 8px 24px rgba(15,23,42,.1)"><h1 style="margin-top:0">${esc(title)}</h1><p>${esc(text)}</p><p><a href="/" style="color:#4338ca">חזרה לאתר</a></p></main></body></html>`;

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      if (q.action === 'me') return res.status(200).json({ user: await serial(() => currentUser(req)) });
      if (q.action === 'unsubscribe') {
        const r = await serial(() => unsubscribe(q));
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(r.ok ? page('הוסרת מרשימת התפוצה', 'לא נשלח אלייך יותר עדכונים במייל. אפשר להצטרף שוב בכל עת מתפריט החשבון באתר.')
          : page('הקישור לא תקין', 'לא הצלחנו לאמת את הקישור. אפשר להסיר את עצמך מתפריט החשבון באתר.'));
      }
      return res.status(400).json({ error: 'פעולה לא מוכרת' });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!isJson(req)) return res.status(415).json({ error: 'בקשה לא תקינה' });
    const b = await readBody(req);
    if (b.action === 'register') return res.status(200).json(await serial(() => register(req, res, b)));
    if (b.action === 'login') return res.status(200).json(await serial(() => login(req, res, b)));
    if (b.action === 'logout') { clearSession(req, res); return res.status(200).json({ ok: true }); }
    if (b.action === 'subscription') return res.status(200).json(await serial(() => setSubscription(req, b)));
    return res.status(400).json({ error: 'פעולה לא מוכרת' });
  } catch (err) {
    return res.status(200).json({ error: String(err.message || err) });
  }
}
