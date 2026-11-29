// שרת הפורום – שמירה לקובץ Excel מקומי (data/forum.xlsx)
// אותו מבנה לשוניות ועמודות כמו בגרסת Google Sheets, כדי שהמעבר יהיה העתק-הדבק.
// עובד בהרצה מקומית (npm run dev / preview). ב-Vercel אין דיסק לכתיבה – שם משתמשים ב-Google Sheets.
//
// ניהול: פותחים את data/forum.xlsx באקסל, משנים status (visible/hidden/locked) או pinned (TRUE),
// שומרים וסוגרים. השרת קורא את הקובץ מחדש בכל בקשה.

import ExcelJS from 'exceljs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { sendReportEmail } from './notify.js';

const FILE = path.resolve(process.env.FORUM_XLSX || 'data/forum.xlsx');
const CATEGORIES = ['reports', 'forecast', 'gear', 'general'];
const PAGE_SIZE = 15;
const REPLY_PAGE_SIZE = 20;
const RATE_LIMIT_MS = 30_000;

const SHEETS = {
  Threads: ['id', 'createdAt', 'lastActivity', 'category', 'title', 'author', 'body', 'replies', 'status', 'pinned'],
  Posts: ['id', 'threadId', 'createdAt', 'author', 'body', 'status'],
  Reports: ['createdAt', 'type', 'targetId', 'client', 'handled'],
};
const WIDTHS = { id: 14, threadId: 14, createdAt: 20, lastActivity: 20, category: 12, title: 40, author: 16, body: 70, replies: 9, status: 10, pinned: 8, type: 8, targetId: 16, client: 38, handled: 9 };

// ---------- קובץ ----------
async function createFile() {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'פורום התחנה';
  for (const [name, headers] of Object.entries(SHEETS)) {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, rightToLeft: true }] });
    ws.columns = headers.map((h) => ({ header: h, key: h, width: WIDTHS[h] || 14 }));
    const head = ws.getRow(1);
    head.font = { bold: true };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
  }
  const now = new Date();
  wb.getWorksheet('Threads').addRow([
    'welcome', now, now, 'general', 'ברוכים הבאים לפורום התחנה – כללים בקצרה', 'מנהל האתר',
    'שלום לכולם!\nכאן משתפים תצפיות, שואלים על התחזית ומדברים על ציוד.\n\n• שומרים על שפה מכבדת\n• דיון אחד לכל נושא – חפשו לפני שפותחים חדש\n• הודעה לא ראויה? לחצו "דיווח"',
    0, 'visible', true,
  ]);
  addValidations(wb);
  await save(wb);
}

function addValidations(wb) {
  // רשימות נפתחות לניהול נוח באקסל
  const list = (values) => ({ type: 'list', allowBlank: true, formulae: [`"${values}"`] });
  const t = wb.getWorksheet('Threads');
  for (let r = 2; r <= 1000; r++) {
    t.getCell(`I${r}`).dataValidation = list('visible,hidden,locked');
    t.getCell(`J${r}`).dataValidation = list('TRUE,FALSE');
  }
  const p = wb.getWorksheet('Posts');
  for (let r = 2; r <= 3000; r++) p.getCell(`F${r}`).dataValidation = list('visible,hidden');
}

async function open() {
  try {
    await fs.access(FILE);
  } catch {
    await createFile();
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);
  return wb;
}

async function save(wb) {
  const tmp = FILE + '.tmp';
  await wb.xlsx.writeFile(tmp);
  try {
    await fs.rename(tmp, FILE); // כתיבה אטומית – הקובץ לא נשבר באמצע
  } catch (e) {
    await fs.rm(tmp, { force: true });
    if (e.code === 'EPERM' || e.code === 'EBUSY') throw new Error('קובץ הפורום פתוח באקסל – סגרו אותו ונסו שוב');
    throw e;
  }
}

// ערך תא → JS רגיל (טקסט עשיר, נוסחה, תאריך)
function plain(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((x) => x.text).join('');
    if ('result' in v) return plain(v.result);
    if (v.text) return v.text;
  }
  return v;
}

function readSheet(wb, name) {
  const ws = wb.getWorksheet(name);
  const headers = SHEETS[name];
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const o = { _row: n };
    headers.forEach((h, i) => (o[h] = plain(row.getCell(i + 1).value)));
    if (o[headers[0]] !== '') rows.push(o);
  });
  return rows;
}

// ---------- לוגיקה ----------
const truthy = (v) => (v === true || String(v).toUpperCase() === 'TRUE' ? 1 : 0);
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
// ExcelJS שומר מחרוזת כתא טקסט (לא נוסחה), כך ש-"=1+1" לא יורץ בפתיחה באקסל – אין צורך בקידומת
const safe = (s) => s;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const lastPost = new Map();
function rateLimit(client) {
  if (!client) return;
  const key = String(client).slice(0, 40);
  const t = lastPost.get(key) || 0;
  if (Date.now() - t < RATE_LIMIT_MS) throw new Error(`רגע… אפשר לשלוח הודעה פעם ב-${RATE_LIMIT_MS / 1000} שניות`);
  lastPost.set(key, Date.now());
}

async function listThreads(p) {
  const wb = await open();
  const q = String(p.q || '').trim().toLowerCase();
  let rows = readSheet(wb, 'Threads').filter((t) => t.status !== 'hidden');
  if (p.category) rows = rows.filter((t) => t.category === p.category);
  if (q) rows = rows.filter((t) => `${t.title} ${t.body}`.toLowerCase().includes(q));
  const key = { new: 'createdAt', replies: 'replies' }[p.sort] || 'lastActivity';
  rows.sort((a, b) => truthy(b.pinned) - truthy(a.pinned) || Number(b[key]) - Number(a[key]));
  const res = paginate(rows, parseInt(p.page, 10) || 1, PAGE_SIZE);
  res.items = res.items.map((t) => ({
    id: String(t.id), category: t.category, title: String(t.title), author: String(t.author),
    preview: String(t.body).slice(0, 180), createdAt: Number(t.createdAt), lastActivity: Number(t.lastActivity),
    replies: Number(t.replies) || 0, pinned: !!truthy(t.pinned), status: t.status,
  }));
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
  res.thread = {
    id: String(t.id), category: t.category, title: String(t.title), author: String(t.author), body: String(t.body),
    createdAt: Number(t.createdAt), pinned: !!truthy(t.pinned), status: t.status,
  };
  return res;
}

async function newThread(b) {
  const author = clean(b.author, 2, 40, 'שם');
  const title = clean(b.title, 4, 120, 'כותרת');
  const text = clean(b.body, 2, 5000, 'תוכן');
  if (!CATEGORIES.includes(b.category)) throw new Error('נא לבחור קטגוריה');
  const wb = await open();
  const id = newId();
  const now = new Date();
  wb.getWorksheet('Threads').addRow([id, now, now, b.category, safe(title), safe(author), safe(text), 0, 'visible', false]);
  await save(wb);
  return { ok: true, id };
}

async function reply(b) {
  const author = clean(b.author, 2, 40, 'שם');
  const text = clean(b.body, 2, 5000, 'תגובה');
  const wb = await open();
  const t = readSheet(wb, 'Threads').find((x) => String(x.id) === String(b.threadId));
  if (!t || t.status === 'hidden') throw new Error('הדיון לא נמצא');
  if (t.status === 'locked') throw new Error('הדיון נעול לתגובות');
  const now = new Date();
  wb.getWorksheet('Posts').addRow([newId(), String(t.id), now, safe(author), safe(text), 'visible']);
  const row = wb.getWorksheet('Threads').getRow(t._row);
  row.getCell(3).value = now; // lastActivity
  row.getCell(8).value = (Number(t.replies) || 0) + 1; // replies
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
  wb.getWorksheet('Reports').addRow([new Date(), b.type, targetId, key, false]);
  await save(wb);

  // שליפת התוכן המדווח לצורך המייל
  const post = b.type === 'post' ? readSheet(wb, 'Posts').find((p) => String(p.id) === targetId) : null;
  const threadId = post ? post.threadId : targetId;
  const thread = readSheet(wb, 'Threads').find((t) => String(t.id) === String(threadId));
  const link = `${process.env.SITE_URL || origin}/forum.html#/t/${encodeURIComponent(threadId)}`;
  // המייל נשלח ברקע – כשל במייל לא מכשיל את הדיווח
  sendReportEmail({ type: b.type, thread, post, link }).catch((e) => console.error('report email failed:', e.message));
  return { ok: true };
}

// כל הכתיבות עוברות בתור אחד – אין דריסה כשכמה גולשים כותבים בו זמנית
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));

async function readBody(req) {
  if (req.body) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  try {
    if (process.env.VERCEL) return res.status(200).json({ error: 'שמירה לאקסל זמינה רק בהרצה מקומית' });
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
      if (b.action === 'report') {
        const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
        const origin = `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
        return res.status(200).json(await serial(() => report(b, origin)));
      }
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
