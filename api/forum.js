// שרת הפורום – שמירה לקובץ Excel מקומי (data/forum.xlsx, דרך store.js)
// אותו מבנה לשוניות ועמודות כמו בגרסת Google Sheets.
// עובד בהרצה מקומית ובשרת Node (Render). ב-Vercel אין דיסק לכתיבה.

import path from 'node:path';
import { open, save, readSheet, updateRow, addRow, truthy, newId, serial, FILE } from './store.js';
import { readBody, originOf } from './http.js';
import { sendReportEmail } from './notify.js';

const CATEGORIES = ['reports', 'forecast', 'gear', 'general'];
const PAGE_SIZE = 15;
const REPLY_PAGE_SIZE = 20;
const RATE_LIMIT_MS = 30_000;

const paginate = (arr, page, size) => {
  const pages = Math.max(1, Math.ceil(arr.length / size));
  const p = Math.min(Math.max(1, page), pages);
  return { items: arr.slice((p - 1) * size, p * size), total: arr.length, page: p, pages };
};
function clean(v, min, max, label) {
  const s = String(v || '').trim();
  if (s.length < min) throw new Error('נא למלא ' + label);
  if (s.length > max) throw new Error(label + ' ארוך מדי');
  return s;
}
// ExcelJS שומר מחרוזת כתא טקסט (לא נוסחה), כך ש-"=1+1" לא יורץ בפתיחה באקסל

const lastPost = new Map();
function rateLimit(client) {
  if (!client) return;
  const key = String(client).slice(0, 40);
  if (Date.now() - (lastPost.get(key) || 0) < RATE_LIMIT_MS) throw new Error(`רגע… אפשר לשלוח הודעה פעם ב-${RATE_LIMIT_MS / 1000} שניות`);
  lastPost.set(key, Date.now());
}

const threadOut = (t) => ({
  id: String(t.id), category: t.category, title: String(t.title), author: String(t.author),
  createdAt: Number(t.createdAt), lastActivity: Number(t.lastActivity), replies: Number(t.replies) || 0,
  pinned: truthy(t.pinned), status: t.status || 'visible',
});

async function listThreads(p) {
  const wb = await open();
  const q = String(p.q || '').trim().toLowerCase();
  let rows = readSheet(wb, 'Threads').filter((t) => t.status !== 'hidden');
  if (p.category) rows = rows.filter((t) => t.category === p.category);
  if (q) rows = rows.filter((t) => `${t.title} ${t.body}`.toLowerCase().includes(q));
  const key = { new: 'createdAt', replies: 'replies' }[p.sort] || 'lastActivity';
  rows.sort((a, b) => truthy(b.pinned) - truthy(a.pinned) || Number(b[key]) - Number(a[key]));
  const res = paginate(rows, parseInt(p.page, 10) || 1, PAGE_SIZE);
  res.items = res.items.map((t) => ({ ...threadOut(t), preview: String(t.body).slice(0, 180) }));
  return res;
}

async function getThread(p) {
  const wb = await open();
  const t = readSheet(wb, 'Threads').find((x) => String(x.id) === String(p.id) && x.status !== 'hidden');
  if (!t) throw new Error('הדיון לא נמצא או הוסר');
  const posts = readSheet(wb, 'Posts')
    .filter((x) => String(x.threadId) === String(t.id) && x.status !== 'hidden')
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
    .map((x) => ({ id: String(x.id), author: String(x.author), body: String(x.body), createdAt: Number(x.createdAt) }));
  const res = paginate(posts, parseInt(p.page, 10) || 1, REPLY_PAGE_SIZE);
  res.thread = { ...threadOut(t), body: String(t.body) };
  return res;
}

async function newThread(b) {
  const author = clean(b.author, 2, 40, 'שם');
  const title = clean(b.title, 4, 120, 'כותרת');
  const body = clean(b.body, 2, 5000, 'תוכן');
  if (!CATEGORIES.includes(b.category)) throw new Error('נא לבחור קטגוריה');
  const wb = await open();
  const id = newId();
  const now = new Date();
  addRow(wb, 'Threads', { id, createdAt: now, lastActivity: now, category: b.category, title, author, body, replies: 0, status: 'visible', pinned: false });
  await save(wb);
  return { ok: true, id };
}

async function reply(b) {
  const author = clean(b.author, 2, 40, 'שם');
  const body = clean(b.body, 2, 5000, 'תגובה');
  const wb = await open();
  const t = readSheet(wb, 'Threads').find((x) => String(x.id) === String(b.threadId));
  if (!t || t.status === 'hidden') throw new Error('הדיון לא נמצא');
  if (t.status === 'locked') throw new Error('הדיון נעול לתגובות');
  const now = new Date();
  addRow(wb, 'Posts', { id: newId(), threadId: String(t.id), createdAt: now, author, body, status: 'visible' });
  updateRow(wb, 'Threads', t._row, { lastActivity: now, replies: (Number(t.replies) || 0) + 1 });
  await save(wb);
  return { ok: true };
}

const lastReport = new Map();
async function report(b, origin) {
  if (!['post', 'thread'].includes(b.type)) throw new Error('בקשה לא תקינה');
  const key = String(b.client || '').slice(0, 40);
  if (Date.now() - (lastReport.get(key) || 0) < 10_000) throw new Error('הדיווח כבר נשלח, תודה!');
  lastReport.set(key, Date.now());

  const wb = await open();
  const targetId = String(b.targetId).slice(0, 40);
  addRow(wb, 'Reports', { createdAt: new Date(), type: b.type, targetId, client: key, handled: false });
  await save(wb);

  const post = b.type === 'post' ? readSheet(wb, 'Posts').find((p) => String(p.id) === targetId) : null;
  const threadId = post ? post.threadId : targetId;
  const thread = readSheet(wb, 'Threads').find((t) => String(t.id) === String(threadId));
  const link = `${origin}/forum.html#/t/${encodeURIComponent(threadId)}`;
  // המייל נשלח ברקע – כשל במייל לא מכשיל את הדיווח
  sendReportEmail({ type: b.type, thread, post, link }).catch((e) => console.error('report email failed:', e.message));
  return { ok: true };
}

export default async function handler(req, res) {
  try {
    if (process.env.VERCEL) return res.status(200).json({ error: 'שמירה לאקסל זמינה רק בשרת Node' });
    if (req.method === 'GET') {
      const p = req.query || {};
      if (p.action === 'ping') return res.status(200).json({ ok: true, storage: 'excel', file: path.relative(process.cwd(), FILE) });
      if (p.action === 'threads') return res.status(200).json(await serial(() => listThreads(p)));
      if (p.action === 'thread') return res.status(200).json(await serial(() => getThread(p)));
      return res.status(400).json({ error: 'פעולה לא מוכרת' });
    }
    if (req.method === 'POST') {
      const b = await readBody(req);
      if (b.website) return res.status(200).json({ ok: true }); // מלכודת ספאם
      if (b.action === 'report') return res.status(200).json(await serial(() => report(b, originOf(req))));
      rateLimit(b.client);
      if (b.action === 'newThread') return res.status(200).json(await serial(() => newThread(b)));
      if (b.action === 'reply') return res.status(200).json(await serial(() => reply(b)));
      return res.status(400).json({ error: 'פעולה לא מוכרת' });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(200).json({ error: String(err.message || err) });
  }
}
