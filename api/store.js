// אחסון משותף: קובץ Excel אחד (data/forum.xlsx) עם כל הלשוניות של האתר.
// כל הכתיבות עוברות בתור אחד (serial) כדי שלא תהיה דריסה בין בקשות במקביל.

import ExcelJS from 'exceljs';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const FILE = path.resolve(process.env.FORUM_XLSX || 'data/forum.xlsx');

export const SHEETS = {
  Threads: ['id', 'createdAt', 'lastActivity', 'category', 'title', 'author', 'body', 'replies', 'status', 'pinned'],
  Posts: ['id', 'threadId', 'createdAt', 'author', 'body', 'status'],
  Reports: ['createdAt', 'type', 'targetId', 'client', 'handled'],
  Users: ['id', 'createdAt', 'name', 'email', 'passwordHash', 'role', 'subscribed', 'lastLogin'],
  Mailings: ['sentAt', 'subject', 'recipients', 'sent', 'failed', 'by', 'status'],
  Settings: ['key', 'value', 'updatedAt'],
};
const WIDTHS = {
  id: 14, threadId: 14, createdAt: 20, lastActivity: 20, category: 12, title: 40, author: 16, body: 70, replies: 9,
  status: 10, pinned: 8, type: 8, targetId: 16, client: 38, handled: 9, name: 18, email: 28, passwordHash: 30,
  role: 8, subscribed: 10, lastLogin: 20, sentAt: 20, subject: 40, recipients: 10, sent: 8, failed: 8, by: 24,
  key: 14, value: 80, updatedAt: 20,
};

function addSheet(wb, name) {
  const headers = SHEETS[name];
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, rightToLeft: true }] });
  ws.columns = headers.map((h) => ({ header: h, key: h, width: WIDTHS[h] || 14 }));
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
  const list = (values) => ({ type: 'list', allowBlank: true, formulae: [`"${values}"`] });
  if (name === 'Threads') for (let r = 2; r <= 1000; r++) {
    ws.getCell(`I${r}`).dataValidation = list('visible,hidden,locked');
    ws.getCell(`J${r}`).dataValidation = list('TRUE,FALSE');
  }
  if (name === 'Posts') for (let r = 2; r <= 3000; r++) ws.getCell(`F${r}`).dataValidation = list('visible,hidden');
  if (name === 'Users') for (let r = 2; r <= 2000; r++) {
    ws.getCell(`F${r}`).dataValidation = list('user,admin');
    ws.getCell(`G${r}`).dataValidation = list('TRUE,FALSE');
  }
  return ws;
}

async function createFile() {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'מזג האוויר עכשיו';
  for (const name of Object.keys(SHEETS)) addSheet(wb, name);
  const now = new Date();
  wb.getWorksheet('Threads').addRow([
    'welcome', now, now, 'general', 'ברוכים הבאים לפורום התחנה – כללים בקצרה', 'מנהל האתר',
    'שלום לכולם!\nכאן משתפים תצפיות, שואלים על התחזית ומדברים על ציוד.\n\n• שומרים על שפה מכבדת\n• דיון אחד לכל נושא – חפשו לפני שפותחים חדש\n• הודעה לא ראויה? לחצו "דיווח"',
    0, 'visible', true,
  ]);
  await save(wb);
}

export async function open() {
  try { await fs.access(FILE); } catch { await createFile(); }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);
  // קובץ ישן בלי לשוניות חדשות → מוסיפים אותן
  for (const name of Object.keys(SHEETS)) if (!wb.getWorksheet(name)) addSheet(wb, name);
  return wb;
}

export async function save(wb) {
  const tmp = FILE + '.tmp';
  await wb.xlsx.writeFile(tmp);
  try {
    await fs.rename(tmp, FILE); // כתיבה אטומית
  } catch (e) {
    await fs.rm(tmp, { force: true });
    if (e.code === 'EPERM' || e.code === 'EBUSY') throw new Error('קובץ הנתונים פתוח באקסל – סגרו אותו ונסו שוב');
    throw e;
  }
}

/** ערך תא → JS רגיל (טקסט עשיר, נוסחה, תאריך) */
export function plain(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((x) => x.text).join('');
    if ('result' in v) return plain(v.result);
    if (v.text) return v.text;
  }
  return v;
}

export function readSheet(wb, name) {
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

/** עדכון תאים בשורה לפי שמות עמודות */
export function updateRow(wb, name, rowNumber, values) {
  const headers = SHEETS[name];
  const row = wb.getWorksheet(name).getRow(rowNumber);
  for (const [k, v] of Object.entries(values)) {
    const i = headers.indexOf(k);
    if (i !== -1) row.getCell(i + 1).value = v;
  }
}

export function addRow(wb, name, obj) {
  wb.getWorksheet(name).addRow(SHEETS[name].map((h) => obj[h] ?? ''));
}

// הגדרות (מפתח/ערך JSON) – למשל התחזית
export function getSetting(wb, key, fallback = null) {
  const r = readSheet(wb, 'Settings').find((x) => x.key === key);
  if (!r) return fallback;
  try { return JSON.parse(r.value); } catch { return fallback; }
}
export function setSetting(wb, key, value) {
  const r = readSheet(wb, 'Settings').find((x) => x.key === key);
  const data = { key, value: JSON.stringify(value), updatedAt: new Date() };
  if (r) updateRow(wb, 'Settings', r._row, data);
  else addRow(wb, 'Settings', data);
}

export const truthy = (v) => v === true || String(v).toUpperCase() === 'TRUE';
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// תור כתיבה/קריאה אחד לכל האתר
let queue = Promise.resolve();
export const serial = (fn) => (queue = queue.then(fn, fn));
