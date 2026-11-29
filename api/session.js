// התחברות: גיבוב סיסמאות (scrypt), עוגיית סשן חתומה (HMAC), אסימוני הסרה מרשימת תפוצה.
import crypto from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { open, readSheet, truthy } from './store.js';

const SECRET_FILE = path.resolve(path.dirname(process.env.FORUM_XLSX || 'data/forum.xlsx'), '.session-secret');
const MAX_AGE = 30 * 24 * 3600; // 30 יום

function loadSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  try { return readFileSync(SECRET_FILE, 'utf8').trim(); } catch {}
  const s = crypto.randomBytes(32).toString('hex');
  try { mkdirSync(path.dirname(SECRET_FILE), { recursive: true }); writeFileSync(SECRET_FILE, s); } catch {}
  return s;
}
const SECRET = loadSecret();

const b64 = (s) => Buffer.from(s).toString('base64url');
const hmac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// ---------- סיסמאות ----------
const scrypt = (pw, salt) => new Promise((ok, fail) => crypto.scrypt(pw, salt, 64, (e, k) => (e ? fail(e) : ok(k))));
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await scrypt(pw, salt)).toString('base64')}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const k = await scrypt(pw, Buffer.from(salt, 'base64'));
  return safeEq(k.toString('base64'), hash);
}

// ---------- עוגיית סשן ----------
export function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map((p) => p.trim().split('=')).filter((x) => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function cookieAttrs(req, maxAge) {
  const secure = String(req.headers['x-forwarded-proto'] || '').startsWith('https') || process.env.NODE_ENV === 'production';
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function setSession(req, res, uid) {
  const payload = b64(JSON.stringify({ uid, exp: Date.now() + MAX_AGE * 1000 }));
  res.setHeader('Set-Cookie', `sid=${payload}.${hmac(payload)}; ${cookieAttrs(req, MAX_AGE)}`);
}
export function clearSession(req, res) {
  res.setHeader('Set-Cookie', `sid=; ${cookieAttrs(req, 0)}`);
}
function sessionUid(req) {
  const [payload, sig] = String(parseCookies(req).sid || '').split('.');
  if (!payload || !sig || !safeEq(hmac(payload), sig)) return null;
  try {
    const { uid, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return exp > Date.now() ? uid : null;
  } catch { return null; }
}

/** המשתמש המחובר (בלי גיבוב הסיסמה) או null */
export async function currentUser(req, wb) {
  const uid = sessionUid(req);
  if (!uid) return null;
  const u = readSheet(wb || (await open()), 'Users').find((x) => String(x.id) === String(uid));
  return u ? publicUser(u) : null;
}
export const publicUser = (u) => ({
  id: String(u.id), name: String(u.name), email: String(u.email), role: u.role === 'admin' ? 'admin' : 'user', subscribed: truthy(u.subscribed),
});

// ---------- הסרה מרשימת תפוצה ----------
export const unsubscribeToken = (email) => hmac('unsub:' + String(email).toLowerCase()).slice(0, 32);
export const checkUnsubscribe = (email, token) => safeEq(unsubscribeToken(email), token || '');

