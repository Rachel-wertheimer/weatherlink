// אזור הניהול – כל הפעולות דורשות משתמש עם role=admin
import { open, save, readSheet, updateRow, addRow, truthy, getSetting, setSetting, serial } from './store.js';
import { readBody, isJson, originOf, esc } from './http.js';
import { currentUser, unsubscribeToken } from './session.js';
import { sendMail, mailStatus, layout, textToHtml } from './mail.js';
import { ICONS } from './forecast.js';
import { resetLocationCache } from './ims.js';

const ok = (o = {}) => ({ ok: true, ...o });

async function overview(wb) {
  const posts = readSheet(wb, 'Posts');
  const threads = readSheet(wb, 'Threads')
    .map((t) => ({
      id: String(t.id), title: String(t.title), author: String(t.author), category: t.category,
      createdAt: Number(t.createdAt), lastActivity: Number(t.lastActivity), status: t.status || 'visible', pinned: truthy(t.pinned),
      replies: posts.filter((p) => String(p.threadId) === String(t.id)).length,
    }))
    .sort((a, b) => b.lastActivity - a.lastActivity);
  const byId = Object.fromEntries(threads.map((t) => [t.id, t]));
  const reports = readSheet(wb, 'Reports').map((r) => {
    const post = r.type === 'post' ? posts.find((p) => String(p.id) === String(r.targetId)) : null;
    const thread = byId[post ? String(post.threadId) : String(r.targetId)];
    return {
      row: r._row, createdAt: Number(r.createdAt), type: r.type, targetId: String(r.targetId), handled: truthy(r.handled),
      threadId: thread?.id, threadTitle: thread?.title, author: post ? String(post.author) : thread?.author,
      excerpt: String(post ? post.body : '').slice(0, 200), targetStatus: post ? post.status : thread?.status,
    };
  }).sort((a, b) => a.handled - b.handled || b.createdAt - a.createdAt);
  const users = readSheet(wb, 'Users');
  return {
    threads, reports,
    stats: {
      threads: threads.length, posts: posts.length, openReports: reports.filter((r) => !r.handled).length,
      users: users.length, subscribers: users.filter((u) => truthy(u.subscribed)).length,
    },
  };
}

function threadPosts(wb, id) {
  return readSheet(wb, 'Posts')
    .filter((p) => String(p.threadId) === String(id))
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
    .map((p) => ({ id: String(p.id), author: String(p.author), body: String(p.body).slice(0, 500), createdAt: Number(p.createdAt), status: p.status || 'visible' }));
}

function subscribers(wb) {
  return readSheet(wb, 'Users').map((u) => ({
    name: String(u.name), email: String(u.email), createdAt: Number(u.createdAt), subscribed: truthy(u.subscribed), role: u.role || 'user',
  })).sort((a, b) => b.createdAt - a.createdAt);
}

function validForecast(f) {
  const headline = String(f?.headline || '').trim().slice(0, 600);
  const days = (Array.isArray(f?.days) ? f.days : []).slice(0, 7).map((d) => ({
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : '',
    icon: ICONS.includes(d.icon) ? d.icon : 'sun',
    min: d.min === '' || d.min == null || Number.isNaN(+d.min) ? null : Math.round(+d.min),
    max: d.max === '' || d.max == null || Number.isNaN(+d.max) ? null : Math.round(+d.max),
    text: String(d.text || '').trim().slice(0, 200),
  })).filter((d) => d.date);
  return { headline, days, updatedAt: Date.now() };
}

/** מייל לרשימת התפוצה – אחד לכל נמען (כתובות לא נחשפות), עם קישור הסרה אישי */
function mailingHtml(origin, subject, body, user) {
  const unsub = `${origin}/api/auth?action=unsubscribe&e=${encodeURIComponent(user.email)}&t=${unsubscribeToken(user.email)}`;
  return layout({
    title: subject,
    bodyHtml: `<p style="margin:0 0 14px">שלום ${esc(user.name)},</p>${textToHtml(body)}
      <p style="margin:20px 0 0"><a href="${esc(origin)}" style="display:inline-block;background:#4338ca;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">למזג האוויר עכשיו</a></p>`,
    footerHtml: `קיבלת את המייל כי נרשמת לעדכונים באתר מזג האוויר עכשיו.<br><a href="${esc(unsub)}" style="color:#475569">להסרה מרשימת התפוצה</a>`,
  });
}

async function sendMailing(wb, b, me, origin) {
  const subject = String(b.subject || '').trim();
  const body = String(b.body || '').trim();
  if (subject.length < 2 || subject.length > 150) throw new Error('נא למלא נושא (עד 150 תווים)');
  if (body.length < 2 || body.length > 20000) throw new Error('נא לכתוב את תוכן ההודעה');

  if (b.test) {
    await sendMail({ to: me.email, name: me.name, subject: `[בדיקה] ${subject}`, html: mailingHtml(origin, subject, body, me) });
    return ok({ test: true });
  }
  const list = readSheet(wb, 'Users').filter((u) => truthy(u.subscribed));
  if (!list.length) throw new Error('אין עדיין רשומים לרשימת התפוצה');
  addRow(wb, 'Mailings', { sentAt: new Date(), subject, recipients: list.length, sent: 0, failed: 0, by: me.email, status: 'sending' });
  await save(wb);
  const row = wb.getWorksheet('Mailings').rowCount;

  // שליחה ברקע, אחד-אחד בקצב של ~2 בשנייה (מגבלת הספקים)
  (async () => {
    let sent = 0, failed = 0, lastError = '';
    for (const u of list) {
      try {
        await sendMail({ to: String(u.email), name: String(u.name), subject, html: mailingHtml(origin, subject, body, { name: u.name, email: u.email }) });
        sent++;
      } catch (e) { failed++; lastError = e.message; }
      await new Promise((r) => setTimeout(r, 550));
    }
    if (lastError) console.error('mailing errors:', lastError);
    await serial(async () => {
      const w = await open();
      updateRow(w, 'Mailings', row, { sent, failed, status: failed ? `done (${failed} failed)` : 'done' });
      await save(w);
    });
  })();
  return ok({ queued: list.length });
}

export default async function handler(req, res) {
  try {
    const me = await serial(() => currentUser(req));
    if (!me) return res.status(401).json({ error: 'צריך להתחבר' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'אין הרשאת ניהול' });

    if (req.method === 'GET') {
      const q = req.query || {};
      const data = await serial(async () => {
        const wb = await open();
        if (q.action === 'overview') return overview(wb);
        if (q.action === 'posts') return { posts: threadPosts(wb, q.id) };
        if (q.action === 'subscribers') {
          const mailings = readSheet(wb, 'Mailings').map((m) => ({ ...m, sentAt: Number(m.sentAt) })).reverse().slice(0, 30);
          return { users: subscribers(wb), mailings, mail: mailStatus(), me: me.email };
        }
        if (q.action === 'forecast') return { forecast: getSetting(wb, 'forecast', null), imsLocation: String(getSetting(wb, 'imsLocation', null) || process.env.IMS_LOCATION_ID || '1') };
        throw new Error('פעולה לא מוכרת');
      });
      return res.status(200).json(data);
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!isJson(req)) return res.status(415).json({ error: 'בקשה לא תקינה' });
    const b = await readBody(req);
    const result = await serial(async () => {
      const wb = await open();
      if (b.action === 'updateThread') {
        const t = readSheet(wb, 'Threads').find((x) => String(x.id) === String(b.id));
        if (!t) throw new Error('הדיון לא נמצא');
        const v = {};
        if (['visible', 'hidden', 'locked'].includes(b.status)) v.status = b.status;
        if (typeof b.pinned === 'boolean') v.pinned = b.pinned;
        updateRow(wb, 'Threads', t._row, v);
        await save(wb);
        return ok();
      }
      if (b.action === 'updatePost') {
        const p = readSheet(wb, 'Posts').find((x) => String(x.id) === String(b.id));
        if (!p) throw new Error('התגובה לא נמצאה');
        if (!['visible', 'hidden'].includes(b.status)) throw new Error('סטטוס לא תקין');
        updateRow(wb, 'Posts', p._row, { status: b.status });
        // עדכון מונה התגובות הגלויות בדיון
        const t = readSheet(wb, 'Threads').find((x) => String(x.id) === String(p.threadId));
        if (t) {
          const visible = readSheet(wb, 'Posts').filter((x) => String(x.threadId) === String(t.id) && (x._row === p._row ? b.status : x.status) !== 'hidden').length;
          updateRow(wb, 'Threads', t._row, { replies: visible });
        }
        await save(wb);
        return ok();
      }
      if (b.action === 'handleReport') {
        const r = readSheet(wb, 'Reports').find((x) => x._row === Number(b.row));
        if (!r) throw new Error('הדיווח לא נמצא');
        updateRow(wb, 'Reports', r._row, { handled: b.handled !== false });
        await save(wb);
        return ok();
      }
      if (b.action === 'saveForecast') {
        const f = validForecast(b.forecast);
        setSetting(wb, 'forecast', f);
        await save(wb);
        return ok({ forecast: f });
      }
      if (b.action === 'setImsLocation') {
        if (!/^d{1,5}$/.test(String(b.id))) throw new Error('יישוב לא תקין');
        setSetting(wb, 'imsLocation', String(b.id));
        await save(wb);
        resetLocationCache();
        return ok();
      }
      if (b.action === 'sendMailing') return sendMailing(wb, b, me, originOf(req));
      throw new Error('פעולה לא מוכרת');
    });
    return res.status(200).json(result);
  } catch (err) {
    return res.status(200).json({ error: String(err.message || err) });
  }
}
