// שליחת מיילים דרך HTTP API (עובד גם ב-Render החינמי שחוסם SMTP).
// ספקים נתמכים (לפי הסדר):
//   Brevo  – BREVO_API_KEY + MAIL_FROM_EMAIL (כתובת שולח מאומתת ב-Brevo, אפשר Gmail)
//   Resend – RESEND_API_KEY (+ MAIL_FROM עם דומיין מאומת כדי לשלוח לכל כתובת)
import { esc } from './http.js';

export function mailStatus() {
  if (process.env.BREVO_API_KEY && process.env.MAIL_FROM_EMAIL) return { provider: 'brevo', canSendToAll: true };
  if (process.env.RESEND_API_KEY) {
    const ownDomain = !!process.env.MAIL_FROM && !/resend\.dev/.test(process.env.MAIL_FROM);
    return { provider: 'resend', canSendToAll: ownDomain };
  }
  return { provider: null, canSendToAll: false };
}

export async function sendMail({ to, name, subject, html }) {
  if (process.env.BREVO_API_KEY && process.env.MAIL_FROM_EMAIL) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: process.env.MAIL_FROM_EMAIL, name: process.env.MAIL_FROM_NAME || 'מזג האוויר עכשיו' },
        to: [{ email: to, ...(name ? { name } : {}) }], subject, htmlContent: html,
      }),
    });
    if (!r.ok) throw new Error(`Brevo HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'מזג האוויר עכשיו <onboarding@resend.dev>', to: [to], subject, html }),
    });
    if (!r.ok) throw new Error(`Resend HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }
  throw new Error('לא הוגדר שירות מייל (RESEND_API_KEY או BREVO_API_KEY)');
}

/** תבנית מייל בעברית, RTL */
export function layout({ title, bodyHtml, footerHtml = '' }) {
  return `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;background:#f4f6fb">
  <div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.7;color:#0f172a;max-width:600px;margin:0 auto;padding:24px">
    <div style="background:linear-gradient(135deg,#4338ca,#7c3aed);color:#fff;border-radius:16px 16px 0 0;padding:20px 24px">
      <div style="font-size:14px;opacity:.9">מזג האוויר עכשיו</div>
      <h1 style="margin:4px 0 0;font-size:22px">${esc(title)}</h1>
    </div>
    <div style="background:#fff;border-radius:0 0 16px 16px;padding:24px">${bodyHtml}</div>
    <div style="color:#475569;font-size:13px;padding:16px 8px">${footerHtml}</div>
  </div></body></html>`;
}

/** טקסט חופשי של מנהל → HTML בטוח (שורות, קישורים) */
export function textToHtml(text) {
  return esc(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#4338ca">$1</a>')
    .split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`).join('');
}
