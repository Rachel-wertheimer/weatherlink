// מייל למנהל על כל דיווח בפורום.
// REPORT_EMAIL – לאן לשלוח (ב-Resend חינמי בלי דומיין: רק למייל שאיתו נרשמתם)
import { sendMail, layout } from './mail.js';
import { esc } from './http.js';

// הגנה על תיבת הדואר: עד 20 מיילים בשעה
const sent = [];
function underCap() {
  const hourAgo = Date.now() - 3600e3;
  while (sent.length && sent[0] < hourAgo) sent.shift();
  if (sent.length >= 20) return false;
  sent.push(Date.now());
  return true;
}

/** @param {{type:'post'|'thread', thread?:object, post?:object, link:string}} r */
export async function sendReportEmail(r) {
  const to = process.env.REPORT_EMAIL?.trim().toLowerCase();
  if (!to) return { skipped: 'no REPORT_EMAIL' };
  if (!underCap()) return { skipped: 'hourly cap' };

  const target = r.type === 'post' ? r.post : r.thread;
  const what = r.type === 'post' ? 'תגובה' : 'דיון';
  const bodyHtml = `
    <p style="margin:0 0 12px;color:#475569">${esc(new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' }))}</p>
    ${r.thread ? `<p style="margin:0"><strong>דיון:</strong> ${esc(r.thread.title)}</p>` : ''}
    ${target ? `<p style="margin:0"><strong>נכתב על ידי:</strong> ${esc(target.author)}</p>
    <blockquote style="margin:12px 0;padding:12px 16px;background:#f1f5f9;border-right:4px solid #dc2626;white-space:pre-line">${esc(String(target.body).slice(0, 1500))}</blockquote>` : '<p>התוכן לא נמצא (ייתכן שכבר הוסר).</p>'}
    <p><a href="${esc(r.link)}" style="display:inline-block;background:#4338ca;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">מעבר לדיון</a></p>
    <p style="color:#475569;font-size:14px">אפשר להסתיר את התוכן מאזור הניהול באתר.</p>`;
  await sendMail({
    to,
    subject: `🚩 דיווח על ${what} בפורום${r.thread?.title ? ` – ${String(r.thread.title).slice(0, 60)}` : ''}`,
    html: layout({ title: `התקבל דיווח על ${what}`, bodyHtml }),
  });
  return { ok: true };
}
