/**
 * פורום התחנה – שרת על Google Sheets (Google Apps Script Web App)
 *
 * התקנה (פירוט מלא ב-FORUM_SETUP.md):
 *  1. גיליון Google חדש ← הרחבות ← Apps Script ← להדביק את הקובץ הזה.
 *  2. להריץ פעם אחת את הפונקציה setup (יוצר את הלשוניות והכותרות).
 *  3. פריסה ← פריסה חדשה ← Web app ← Execute as: Me, Who has access: Anyone.
 *  4. להעתיק את כתובת ה-/exec לקובץ .env באתר: VITE_FORUM_URL=...
 *
 * ניהול (ישירות בגיליון):
 *  - status: visible (מוצג) / hidden (מוסתר) / locked (דיון נעול לתגובות)
 *  - pinned: TRUE כדי לנעוץ דיון בראש הרשימה
 *  - לשונית Reports: דיווחי גולשים על הודעות
 */

const CATEGORIES = ['reports', 'forecast', 'gear', 'general'];
const PAGE_SIZE = 15;
const REPLY_PAGE_SIZE = 20;
const RATE_LIMIT_SECONDS = 30;   // זמן מינימלי בין הודעות מאותו דפדפן
const CACHE_SECONDS = 60;
const REPORT_EMAIL = '';  // לאן לשלוח מייל על כל דיווח (ריק = בלי מייל)
const SITE_URL = '';      // כתובת האתר לקישור במייל, למשל https://weatherlink-il.onrender.com

const SHEETS = {
  Threads: ['id', 'createdAt', 'lastActivity', 'category', 'title', 'author', 'body', 'replies', 'status', 'pinned'],
  Posts: ['id', 'threadId', 'createdAt', 'author', 'body', 'status'],
  Reports: ['createdAt', 'type', 'targetId', 'client', 'handled'],
};

// ---------- הקמה ----------
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  for (const [name, headers] of Object.entries(SHEETS)) {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e0e7ff');
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
  }
  const t = ss.getSheetByName('Threads');
  // רשימה נפתחת לסטטוס ולנעיצה – נוח לניהול
  const statusRule = SpreadsheetApp.newDataValidation().requireValueInList(['visible', 'hidden', 'locked']).build();
  t.getRange('I2:I').setDataValidation(statusRule);
  t.getRange('J2:J').insertCheckboxes();
  ss.getSheetByName('Posts').getRange('F2:F')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['visible', 'hidden']).build());
  ss.getSheetByName('Reports').getRange('E2:E').insertCheckboxes();
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('גיליון1');
  if (def && ss.getSheets().length > 3) ss.deleteSheet(def);
}

// עריכה ידנית בגיליון (הסתרה/נעיצה/נעילה) מנקה את המטמון מיד
function onEdit() {
  bumpCache();
}

// ---------- HTTP ----------
function doGet(e) {
  const p = e.parameter || {};
  try {
    if (p.action === 'threads') return json(cached('threads:' + JSON.stringify(p), () => listThreads(p)));
    if (p.action === 'thread') return json(cached('thread:' + JSON.stringify(p), () => getThread(p)));
    return json({ ok: true, service: 'forum' });
  } catch (err) {
    return json({ error: String(err.message || err) });
  }
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (_) { return json({ error: 'בקשה לא תקינה' }); }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    if (body.website) return json({ ok: true }); // מלכודת ספאם
    if (body.action === 'report') return json(report(body));
    rateLimit(body.client);
    if (body.action === 'newThread') return json(newThread(body));
    if (body.action === 'reply') return json(reply(body));
    return json({ error: 'פעולה לא מוכרת' });
  } catch (err) {
    return json({ error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- קריאה ----------
function listThreads(p) {
  const page = Math.max(1, parseInt(p.page, 10) || 1);
  const q = String(p.q || '').trim().toLowerCase();
  let rows = readAll('Threads').filter((t) => t.status !== 'hidden');
  if (p.category) rows = rows.filter((t) => t.category === p.category);
  if (q) rows = rows.filter((t) => (String(t.title) + ' ' + String(t.body)).toLowerCase().indexOf(q) !== -1);
  const key = { new: 'createdAt', replies: 'replies' }[p.sort] || 'lastActivity';
  rows.sort((a, b) => (truthy(b.pinned) - truthy(a.pinned)) || (Number(b[key]) - Number(a[key])));
  const res = paginate(rows, page, PAGE_SIZE);
  res.items = res.items.map((t) => ({
    id: String(t.id), category: t.category, title: String(t.title), author: String(t.author),
    preview: String(t.body).slice(0, 180), createdAt: Number(t.createdAt), lastActivity: Number(t.lastActivity),
    replies: Number(t.replies) || 0, pinned: truthy(t.pinned), status: t.status,
  }));
  return res;
}

function getThread(p) {
  const t = readAll('Threads').find((x) => String(x.id) === String(p.id) && x.status !== 'hidden');
  if (!t) throw new Error('הדיון לא נמצא או הוסר');
  const posts = readAll('Posts')
    .filter((x) => String(x.threadId) === String(t.id) && x.status !== 'hidden')
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
    .map((x) => ({ id: String(x.id), author: String(x.author), body: String(x.body), createdAt: Number(x.createdAt) }));
  const res = paginate(posts, Math.max(1, parseInt(p.page, 10) || 1), REPLY_PAGE_SIZE);
  res.thread = {
    id: String(t.id), category: t.category, title: String(t.title), author: String(t.author), body: String(t.body),
    createdAt: Number(t.createdAt), pinned: truthy(t.pinned), status: t.status,
  };
  return res;
}

// ---------- כתיבה ----------
function newThread(b) {
  const author = clean(b.author, 2, 40, 'שם');
  const title = clean(b.title, 4, 120, 'כותרת');
  const text = clean(b.body, 2, 5000, 'תוכן');
  if (CATEGORIES.indexOf(b.category) === -1) throw new Error('נא לבחור קטגוריה');
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const now = Date.now();
  sheet('Threads').appendRow([id, now, now, b.category, safe(title), safe(author), safe(text), 0, 'visible', false]);
  bumpCache();
  return { ok: true, id: id };
}

function reply(b) {
  const author = clean(b.author, 2, 40, 'שם');
  const text = clean(b.body, 2, 5000, 'תגובה');
  const sh = sheet('Threads');
  const ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  const idx = ids.findIndex((r) => String(r[0]) === String(b.threadId));
  if (idx === -1) throw new Error('הדיון לא נמצא');
  const row = idx + 2;
  const status = sh.getRange(row, 9).getValue();
  if (status === 'hidden') throw new Error('הדיון לא נמצא');
  if (status === 'locked') throw new Error('הדיון נעול לתגובות');
  const now = Date.now();
  sheet('Posts').appendRow([Date.now().toString(36) + Math.random().toString(36).slice(2, 6), String(b.threadId), now, safe(author), safe(text), 'visible']);
  sh.getRange(row, 3).setValue(now);                                   // lastActivity
  sh.getRange(row, 8).setValue((Number(sh.getRange(row, 8).getValue()) || 0) + 1); // replies
  bumpCache();
  return { ok: true };
}

function report(b) {
  if (['post', 'thread'].indexOf(b.type) === -1) throw new Error('בקשה לא תקינה');
  const targetId = String(b.targetId).slice(0, 40);
  sheet('Reports').appendRow([new Date(), b.type, targetId, String(b.client || '').slice(0, 40), false]);
  if (REPORT_EMAIL) {
    try {
      const post = b.type === 'post' ? readAll('Posts').find((p) => String(p.id) === targetId) : null;
      const threadId = post ? String(post.threadId) : targetId;
      const thread = readAll('Threads').find((t) => String(t.id) === threadId);
      const target = post || thread;
      const what = b.type === 'post' ? 'תגובה' : 'דיון';
      MailApp.sendEmail({
        to: REPORT_EMAIL,
        subject: '🚩 דיווח על ' + what + ' בפורום' + (thread ? ' – ' + String(thread.title).slice(0, 60) : ''),
        body: 'התקבל דיווח על ' + what + '.\n\n' +
          (thread ? 'דיון: ' + thread.title + '\n' : '') +
          (target ? 'נכתב על ידי: ' + target.author + '\n\n' + String(target.body).slice(0, 1500) + '\n\n' : '') +
          (SITE_URL ? 'קישור: ' + SITE_URL + '/forum.html#/t/' + encodeURIComponent(threadId) + '\n' : '') +
          'להסתרה: בגיליון משנים את status ל-hidden.',
      });
    } catch (err) {
      console.error('report email failed', err);
    }
  }
  return { ok: true };
}

// ---------- עזרים ----------
function sheet(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('הגיליון לא הוקם – הריצו את setup');
  return sh;
}
function readAll(name) {
  const values = sheet(name).getDataRange().getValues();
  const headers = values.shift();
  return values.filter((r) => r[0] !== '').map((r) => {
    const o = {};
    headers.forEach((h, i) => (o[h] = r[i]));
    return o;
  });
}
function paginate(arr, page, size) {
  const pages = Math.max(1, Math.ceil(arr.length / size));
  const p = Math.min(page, pages);
  return { items: arr.slice((p - 1) * size, p * size), total: arr.length, page: p, pages: pages };
}
function clean(v, min, max, label) {
  const s = String(v || '').trim();
  if (s.length < min) throw new Error('נא למלא ' + label);
  if (s.length > max) throw new Error(label + ' ארוך מדי');
  return s;
}
// מונע הזרקת נוסחאות לגיליון (=, +, -, @)
function safe(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; }
function truthy(v) { return v === true || v === 'TRUE' || v === 'true' ? 1 : 0; }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function rateLimit(client) {
  if (!client) return;
  const cache = CacheService.getScriptCache();
  const key = 'rl:' + String(client).slice(0, 40);
  if (cache.get(key)) throw new Error('רגע… אפשר לשלוח הודעה פעם ב-' + RATE_LIMIT_SECONDS + ' שניות');
  cache.put(key, '1', RATE_LIMIT_SECONDS);
}

// מטמון קריאות: גרסה שמתחלפת בכל כתיבה, כך שאין נתונים ישנים אחרי פרסום
function cacheVersion() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('v') || '1';
}
function bumpCache() {
  PropertiesService.getScriptProperties().setProperty('v', String(Date.now()));
}
function cached(key, fn) {
  const cache = CacheService.getScriptCache();
  const k = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, cacheVersion() + key));
  const hit = cache.get(k);
  if (hit) return JSON.parse(hit);
  const val = fn();
  const s = JSON.stringify(val);
  if (s.length < 90000) cache.put(k, s, CACHE_SECONDS);
  return val;
}
