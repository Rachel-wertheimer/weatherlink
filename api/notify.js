// התראות במייל למנהל – דרך Resend (API ב-HTTPS, עובד גם ב-Render החינמי שחוסם SMTP).
// משתני סביבה:
//   RESEND_API_KEY  – מפתח מ-resend.com (API Keys)
//   REPORT_EMAIL    – לאן לשלוח. בחשבון Resend בלי דומיין מאומת אפשר לשלוח רק למייל שאיתו נרשמתם.
//   MAIL_FROM       – אופציונלי. ברירת מחדל: onboarding@resend.dev
// בלי מפתח – לא נשלח מייל (הדיווח עדיין נשמר בקובץ).

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// הגנה על תיבת הדואר: עד 20 מיילים בשעה
const sent = [];
function underCap() {
  const hourAgo = Date.now() - 3600e3;
  while (sent.length && sent[0] < hourAgo) sent.shift();
  if (sent.length >= 20) return false;
  sent.push(Date.now());
  return true;
}

/**
 * @param {{type:'post'|'thread', thread?:object, post?:object, link:string}} r
 */
export async function sendReportEmail(r) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.REPORT_EMAIL?.trim().toLowerCase();
  if (!key || !to) return { skipped: 'no RESEND_API_KEY / REPORT_EMAIL' };
  if (!underCap()) return { skipped: 'hourly cap' };

  const target = r.type === 'post' ? r.post : r.thread;
  const what = r.type === 'post' ? 'תגובה' : 'דיון';
  const subject = `🚩 דיווח על ${what} בפורום${r.thread?.title ? ` – ${String(r.thread.title).slice(0, 60)}` : ''}`;
  const html = `
  <div dir="rtl" lang="he" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.7;color:#0f172a;max-width:600px">
    <h2 style="margin:0 0 8px">התקבל דיווח על ${what} בפורום</h2>
    <p style="margin:0 0 16px;color:#475569">${esc(new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' }))}</p>
    ${r.thread ? `<p style="margin:0"><strong>דיון:</strong> ${esc(r.thread.title)}</p>` : ''}
    ${target ? `<p style="margin:0"><strong>נכתב על ידי:</strong> ${esc(target.author)}</p>
    <blockquote style="margin:12px 0;padding:12px 16px;background:#f1f5f9;border-inline-start:4px solid #dc2626;white-space:pre-line">${esc(String(target.body).slice(0, 1500))}</blockquote>` : '<p>התוכן לא נמצא (ייתכן שכבר הוסר).</p>'}
    <p><a href="${esc(r.link)}" style="display:inline-block;background:#4338ca;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">מעבר לדיון</a></p>
    <p style="color:#475569;font-size:14px">להסתרה: בקובץ הפורום משנים את עמודת status ל-hidden.</p>
  </div>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'פורום התחנה <onboarding@resend.dev>', to: [to], subject, html }),
  });
  if (!res.ok) throw new Error(`Resend HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return { ok: true };
}
