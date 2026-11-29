// שכבת נתונים לפורום. אותו ממשק לשני מקורות:
//  1. Google Sheets – דרך Web App של Google Apps Script (VITE_FORUM_URL)
//  2. מצב דמו – localStorage בדפדפן, כשאין כתובת מוגדרת
//  3. שרת מקומי – api/forum.js ששומר לקובץ Excel (data/forum.xlsx) בהרצה מקומית
// סדר הבחירה: Google Sheets אם הוגדר, אחרת שרת Excel אם זמין, אחרת דמו.
// כל התשובות בפורמט: { items, total, page, pages } / { thread, posts, ... } / { ok, id } / { error }

const SHEETS_URL = import.meta.env.VITE_FORUM_URL || '';
export const PAGE_SIZE = 15;
export const REPLY_PAGE_SIZE = 20;

export const CATEGORIES = [
  { id: 'reports', name: 'דיווחים ותצפיות', tone: '#0284c7' },
  { id: 'forecast', name: 'תחזיות ודיונים', tone: '#7c3aed' },
  { id: 'gear', name: 'ציוד ותחנות', tone: '#ea580c' },
  { id: 'general', name: 'כללי', tone: '#0d9488' },
];
export const catById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES.at(-1);

// מזהה לקוח אקראי – לצורך הגבלת קצב בשרת (לא מידע אישי)
export function clientId() {
  let id = localStorage.getItem('forum-client');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('forum-client', id);
  }
  return id;
}

// ===== Google Sheets (Apps Script Web App) / שרת Excel מקומי – אותו פרוטוקול =====
async function remoteGet(base, params) {
  const u = new URL(base, location.origin);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  const r = await fetch(u, { redirect: 'follow' });
  if (!r.ok) throw new Error('השרת לא זמין כרגע');
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}
async function remotePost(base, body) {
  // text/plain כדי להימנע מבקשת preflight של CORS (Apps Script לא תומך ב-OPTIONS)
  const r = await fetch(base, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, client: clientId() }),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}

// ===== מצב דמו (localStorage) =====
const KEY = 'forum-demo-v1';
const now = Date.now();
const H = 3600e3;
function seed() {
  const t = (id, cat, title, author, body, ago, replies = [], pinned = false) => ({
    id, category: cat, title, author, body, createdAt: now - ago, pinned, status: 'visible',
    posts: replies.map(([a, b, rAgo], i) => ({ id: `${id}-${i}`, author: a, body: b, createdAt: now - rAgo, status: 'visible' })),
  });
  return [
    t('welcome', 'general', 'ברוכים הבאים לפורום התחנה – כללים בקצרה', 'מנהל האתר',
      'שלום לכולם!\nכאן משתפים תצפיות, שואלים על התחזית ומדברים על ציוד.\n\n• שומרים על שפה מכבדת\n• דיון אחד לכל נושא – חפשו לפני שפותחים חדש\n• דיווח על הודעה לא ראויה – בכפתור "דיווח"',
      72 * H, [], true),
    t('t1', 'reports', 'ממטר חזק בשעה 06:40 – מישהו עוד קיבל?', 'דנה', 'התעוררתי לרעש של גשם חזק, נראה שירדו כמה מילימטרים בתוך רבע שעה. אצלכם?', 5 * H,
      [['יוסי', 'אצלנו בצפון העיר רק טפטוף קל.', 4.5 * H], ['מנהל האתר', 'התחנה רשמה 4.8 מ״מ היום, רובם בין 05:00 ל-08:00.', 4 * H], ['רוני', 'גם אצלנו היה חזק, עם משבים.', 3 * H]]),
    t('t2', 'forecast', 'מה צפוי לסוף השבוע? נראה שהלחץ ממשיך לרדת', 'אבי', 'הלחץ ירד ביותר מ-5 hPa ביממה האחרונה. זה סימן לעוד מערכת?', 9 * H,
      [['מיכל', 'לפי המודלים יש עוד גל גשם ביום שישי.', 8 * H]]),
    t('t3', 'gear', 'איפה הכי נכון למקם את ה-ISS על הגג?', 'שירה', 'קניתי Vantage Vue ואני מתלבטת לגבי הגובה ומרחק מהקירות. יש המלצות?', 30 * H,
      [['מנהל האתר', 'כלל אצבע: לפחות 1.5 מ׳ מעל הגג, רחוק ממקורות חום ומזגנים, ומד הרוח כמה שיותר גבוה.', 28 * H], ['אבי', 'ותוודאי שהפאנל הסולארי פונה דרומה.', 27 * H]]),
    t('t4', 'reports', 'ערפל כבד הבוקר בעמק', 'נועה', 'ראות של פחות מ-100 מטר בכביש. זהירות בנסיעה!', 50 * H),
  ];
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(d)) return d; } catch {}
  const d = seed();
  localStorage.setItem(KEY, JSON.stringify(d));
  return d;
}
const store = (d) => localStorage.setItem(KEY, JSON.stringify(d));
const delay = (v) => new Promise((r) => setTimeout(() => r(v), 150));
const lastActivity = (t) => Math.max(t.createdAt, ...t.posts.map((p) => p.createdAt));
const paginate = (arr, page, size) => {
  const pages = Math.max(1, Math.ceil(arr.length / size));
  const p = Math.min(Math.max(1, page), pages);
  return { items: arr.slice((p - 1) * size, p * size), total: arr.length, page: p, pages };
};

function validate({ author, title, body, category }, isThread) {
  if (!author || author.trim().length < 2) return 'נא למלא שם (2 תווים לפחות)';
  if (author.trim().length > 40) return 'השם ארוך מדי';
  if (isThread && (!title || title.trim().length < 4)) return 'נא למלא כותרת (4 תווים לפחות)';
  if (isThread && title.trim().length > 120) return 'הכותרת ארוכה מדי (עד 120 תווים)';
  if (isThread && !CATEGORIES.some((c) => c.id === category)) return 'נא לבחור קטגוריה';
  if (!body || body.trim().length < 2) return 'נא לכתוב תוכן';
  if (body.length > 5000) return 'ההודעה ארוכה מדי (עד 5,000 תווים)';
  return null;
}

const demo = {
  async listThreads({ category, q, sort = 'activity', page = 1 }) {
    let list = load().filter((t) => t.status !== 'hidden');
    if (category) list = list.filter((t) => t.category === category);
    if (q) { const s = q.trim().toLowerCase(); list = list.filter((t) => (t.title + ' ' + t.body).toLowerCase().includes(s)); }
    const key = { activity: lastActivity, new: (t) => t.createdAt, replies: (t) => t.posts.length }[sort] || lastActivity;
    list.sort((a, b) => (b.pinned - a.pinned) || key(b) - key(a));
    const res = paginate(list, page, PAGE_SIZE);
    res.items = res.items.map(({ posts, body, ...t }) => ({
      ...t, preview: body.slice(0, 180), replies: posts.filter((p) => p.status !== 'hidden').length, lastActivity: lastActivity({ ...t, posts }),
    }));
    return delay(res);
  },
  async getThread({ id, page = 1 }) {
    const t = load().find((x) => x.id === id && x.status !== 'hidden');
    if (!t) throw new Error('הדיון לא נמצא או הוסר');
    const { posts, ...thread } = t;
    return delay({ thread, ...paginate(posts.filter((p) => p.status !== 'hidden'), page, REPLY_PAGE_SIZE) });
  },
  async createThread(data) {
    const err = validate(data, true); if (err) throw new Error(err);
    const d = load();
    const id = Date.now().toString(36);
    d.push({ id, category: data.category, title: data.title.trim(), author: data.author.trim(), body: data.body.trim(), createdAt: Date.now(), pinned: false, status: 'visible', posts: [] });
    store(d);
    return delay({ ok: true, id });
  },
  async reply(data) {
    const err = validate(data, false); if (err) throw new Error(err);
    const d = load();
    const t = d.find((x) => x.id === data.threadId);
    if (!t) throw new Error('הדיון לא נמצא');
    if (t.status === 'locked') throw new Error('הדיון נעול לתגובות');
    t.posts.push({ id: `${t.id}-${Date.now().toString(36)}`, author: data.author.trim(), body: data.body.trim(), createdAt: Date.now(), status: 'visible' });
    store(d);
    return delay({ ok: true });
  },
  async report() { return delay({ ok: true }); },
};

const remote = (base) => ({
  listThreads: (p) => remoteGet(base, { action: 'threads', ...p }),
  getThread: (p) => remoteGet(base, { action: 'thread', ...p }),
  createThread: (d) => { const e = validate(d, true); if (e) return Promise.reject(new Error(e)); return remotePost(base, { action: 'newThread', ...d }); },
  reply: (d) => { const e = validate(d, false); if (e) return Promise.reject(new Error(e)); return remotePost(base, { action: 'reply', ...d }); },
  report: (d) => remotePost(base, { action: 'report', ...d }),
});

// בחירת מקור הנתונים פעם אחת
let backend = demo;
let mode = 'demo';
let storageFile = '';
const ready = (async () => {
  if (SHEETS_URL) { backend = remote(SHEETS_URL); mode = 'sheets'; return; }
  try {
    const j = await (await fetch('/api/forum?action=ping', { cache: 'no-store' })).json();
    if (j.ok) { backend = remote('/api/forum'); mode = 'excel'; storageFile = j.file; }
  } catch { /* אין שרת – נשארים בדמו */ }
})();

/** 'sheets' | 'excel' | 'demo' */
export async function getMode() { await ready; return { mode, file: storageFile }; }

export const api = {
  listThreads: async (p) => (await ready, backend.listThreads(p)),
  getThread: async (p) => (await ready, backend.getThread(p)),
  createThread: async (d) => (await ready, backend.createThread(d)),
  reply: async (d) => (await ready, backend.reply(d)),
  report: async (d) => (await ready, backend.report(d)),
};
