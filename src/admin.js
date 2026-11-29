import { initShell, getUser, openAuth, apiPost, toast } from './shell.js';
import { israelDate, addDays } from './data/summary.js';
import * as f from './format.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const CAT = { reports: 'דיווחים ותצפיות', forecast: 'תחזיות ודיונים', gear: 'ציוד ותחנות', general: 'כללי' };
const STATUS = { visible: 'מוצג', hidden: 'מוסתר', locked: 'נעול' };
const ICONS = { sun: 'בהיר ☀️', cloud: 'מעונן חלקית ⛅', overcast: 'מעונן ☁️', rain: 'גשום 🌧️', storm: 'סוער ⛈️' };

async function apiGet(action, params = {}) {
  const u = new URLSearchParams({ action, ...params });
  const j = await (await fetch(`/api/admin?${u}`, { cache: 'no-store' })).json();
  if (j.error) throw new Error(j.error);
  return j;
}
const post = (action, body) => apiPost('/api/admin', { action, ...body });

// ===== שער כניסה =====
let gateKey = null;
async function gate() {
  const user = await getUser();
  const key = user ? `${user.id}:${user.role}` : 'none';
  if (key === gateKey) return;
  gateKey = key;
  const g = $('gate');
  if (user?.role === 'admin') {
    g.hidden = true;
    $('app').hidden = false;
    loadAll();
    return;
  }
  $('app').hidden = true;
  g.hidden = false;
  g.innerHTML = user
    ? `<h2 class="text-xl font-bold">אין לך הרשאת ניהול</h2><p class="mbs-1 text-ink-muted">החשבון ${esc(user.email)} אינו חשבון מנהל.</p>`
    : `<h2 class="text-xl font-bold">צריך להתחבר כמנהל</h2><p class="mbs-1 text-ink-muted">אזור זה פתוח רק למנהלי האתר.</p>
       <button type="button" class="btn btn-primary mbs-4" id="gate-login">התחברות</button>`;
  $('gate-login')?.addEventListener('click', () => openAuth('login'));
}

// ===== לשוניות =====
const TABS = ['forum', 'forecast', 'mail'];
function selectTab(name, focus = false) {
  for (const t of TABS) {
    const on = t === name;
    $(`t-${t}`).setAttribute('aria-selected', String(on));
    $(`t-${t}`).tabIndex = on ? 0 : -1;
    $(`p-${t}`).hidden = !on;
  }
  if (focus) $(`t-${name}`).focus();
  history.replaceState(null, '', `#${name}`);
}
TABS.forEach((t, i) => {
  $(`t-${t}`).addEventListener('click', () => selectTab(t));
  $(`t-${t}`).addEventListener('keydown', (e) => {
    // ב-RTL: חץ שמאלה = הבא, חץ ימינה = הקודם
    const d = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    if (d) { e.preventDefault(); selectTab(TABS[(i + d + TABS.length) % TABS.length], true); }
    if (e.key === 'Home') { e.preventDefault(); selectTab(TABS[0], true); }
    if (e.key === 'End') { e.preventDefault(); selectTab(TABS.at(-1), true); }
  });
});
selectTab(TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'forum');

function loadAll() {
  loadForum();
  loadForecast();
  loadMail();
}

// ===== פורום =====
let threads = [];
async function loadForum() {
  try {
    const d = await apiGet('overview');
    threads = d.threads;
    const s = d.stats;
    $('stats').innerHTML = [
      ['דיונים', s.threads], ['תגובות', s.posts], ['דיווחים פתוחים', s.openReports], ['משתמשים', s.users], ['ברשימת התפוצה', s.subscribers],
    ].map(([l, v]) => `<li class="glass p-3"><p class="text-sm text-white/90">${l}</p><p class="num font-display text-2xl font-bold">${v}</p></li>`).join('');
    renderReports(d.reports);
    renderThreads();
  } catch (e) { toast(e.message); }
}

function renderReports(list) {
  $('reports').innerHTML = list.length ? list.map((r) => `
    <li class="card flex flex-wrap items-start gap-4 ${r.handled ? 'opacity-70' : ''}">
      <div class="min-w-0 grow">
        <p class="flex flex-wrap items-center gap-2 text-sm">
          <span class="cat-badge" style="--tone:${r.handled ? '#64748b' : '#dc2626'}">${r.handled ? 'טופל' : 'חדש'}</span>
          <span class="text-ink-muted">${f.dateTime(r.createdAt)} · ${r.type === 'post' ? 'תגובה' : 'דיון'}</span>
          ${r.targetStatus === 'hidden' ? '<span class="cat-badge" style="--tone:#64748b">התוכן מוסתר</span>' : ''}
        </p>
        <p class="mbs-1 font-bold" dir="auto">${r.threadId ? `<a class="hover:text-accent underline" href="/forum.html#/t/${encodeURIComponent(r.threadId)}" target="_blank" rel="noopener">${esc(r.threadTitle)}<span class="sr-only"> (בלשונית חדשה)</span></a>` : 'התוכן לא נמצא'}</p>
        ${r.author ? `<p class="text-sm text-ink-muted">נכתב על ידי ${esc(r.author)}</p>` : ''}
        ${r.excerpt ? `<p class="post-body mbs-2 rounded-lg bg-[var(--surface-2)] p-3 text-sm" dir="auto">${esc(r.excerpt)}</p>` : ''}
      </div>
      <div class="flex flex-wrap gap-2">
        ${r.targetStatus && r.targetStatus !== 'hidden' ? `<button type="button" class="btn btn-ghost text-sm" data-hide-type="${r.type}" data-hide-id="${esc(r.type === 'post' ? r.targetId : r.threadId)}">הסתרת התוכן</button>` : ''}
        <button type="button" class="btn ${r.handled ? 'btn-ghost' : 'btn-primary'} text-sm" data-report-row="${r.row}" data-handled="${!r.handled}">${r.handled ? 'סימון כלא טופל' : 'סימון כטופל ✔'}</button>
      </div>
    </li>`).join('') : '<li class="card text-ink-muted">אין דיווחים 🎉</li>';
}

$('reports').addEventListener('click', async (e) => {
  const h = e.target.closest('[data-hide-id]');
  const r = e.target.closest('[data-report-row]');
  try {
    if (h) {
      if (h.dataset.hideType === 'post') await post('updatePost', { id: h.dataset.hideId, status: 'hidden' });
      else await post('updateThread', { id: h.dataset.hideId, status: 'hidden' });
      toast('התוכן הוסתר מהאתר');
    } else if (r) {
      await post('handleReport', { row: Number(r.dataset.reportRow), handled: r.dataset.handled === 'true' });
      toast(r.dataset.handled === 'true' ? 'הדיווח סומן כטופל' : 'הדיווח הוחזר לרשימה');
    } else return;
    loadForum();
  } catch (err) { toast(err.message); }
});

function renderThreads() {
  const q = $('th-q').value.trim().toLowerCase();
  const st = $('th-status').value;
  const list = threads.filter((t) => (!st || t.status === st) && (!q || `${t.title} ${t.author}`.toLowerCase().includes(q)));
  $('threads').innerHTML = list.map((t) => `
    <tr class="border-bs border-line align-top" data-id="${esc(t.id)}">
      <td class="p-3">
        <a class="font-bold hover:text-accent" dir="auto" href="/forum.html#/t/${encodeURIComponent(t.id)}" target="_blank" rel="noopener">${esc(t.title)}<span class="sr-only"> (בלשונית חדשה)</span></a>
        <p class="text-ink-muted">${esc(t.author)} · ${CAT[t.category] || t.category}</p>
      </td>
      <td class="p-3 num">${t.replies}</td>
      <td class="p-3 num whitespace-nowrap">${f.dateTime(t.lastActivity)}</td>
      <td class="p-3">
        <label class="sr-only" for="st-${esc(t.id)}">מצב הדיון ${esc(t.title)}</label>
        <select id="st-${esc(t.id)}" class="field w-auto py-1.5" data-action="status">
          ${Object.entries(STATUS).map(([v, l]) => `<option value="${v}" ${t.status === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </td>
      <td class="p-3">
        <input type="checkbox" class="h-5 w-5 accent-[var(--accent)]" data-action="pin" ${t.pinned ? 'checked' : ''} aria-label="נעיצת הדיון ${esc(t.title)}">
      </td>
      <td class="p-3"><button type="button" class="btn btn-ghost py-1.5 text-sm" data-action="posts" aria-expanded="false">תגובות</button></td>
    </tr>`).join('') || '<tr><td colspan="6" class="p-4 text-ink-muted">לא נמצאו דיונים</td></tr>';
}
$('th-q').addEventListener('input', renderThreads);
$('th-status').addEventListener('change', renderThreads);

$('threads').addEventListener('change', async (e) => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  try {
    if (e.target.dataset.action === 'status') await post('updateThread', { id: tr.dataset.id, status: e.target.value });
    if (e.target.dataset.action === 'pin') await post('updateThread', { id: tr.dataset.id, pinned: e.target.checked });
    const t = threads.find((x) => x.id === tr.dataset.id);
    if (e.target.dataset.action === 'status') t.status = e.target.value;
    if (e.target.dataset.action === 'pin') t.pinned = e.target.checked;
    toast('נשמר');
  } catch (err) { toast(err.message); }
});

$('threads').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action="posts"]');
  const pBtn = e.target.closest('[data-post-id]');
  if (pBtn) {
    const next = pBtn.dataset.status === 'hidden' ? 'visible' : 'hidden';
    try {
      await post('updatePost', { id: pBtn.dataset.postId, status: next });
      pBtn.dataset.status = next;
      pBtn.textContent = next === 'hidden' ? 'הצגה' : 'הסתרה';
      pBtn.closest('li').classList.toggle('opacity-50', next === 'hidden');
      toast(next === 'hidden' ? 'התגובה הוסתרה' : 'התגובה מוצגת שוב');
    } catch (err) { toast(err.message); }
    return;
  }
  if (!btn) return;
  const tr = btn.closest('tr');
  const open = tr.nextElementSibling?.classList.contains('posts-row');
  if (open) { tr.nextElementSibling.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
  btn.setAttribute('aria-expanded', 'true');
  const row = document.createElement('tr');
  row.className = 'posts-row bg-[var(--surface-2)]';
  row.innerHTML = '<td colspan="6" class="p-3">טוען…</td>';
  tr.after(row);
  try {
    const { posts } = await apiGet('posts', { id: tr.dataset.id });
    row.firstElementChild.innerHTML = posts.length ? `<ul class="space-y-2">${posts.map((p) => `
      <li class="flex items-start gap-3 rounded-lg bg-[var(--surface)] p-3 ${p.status === 'hidden' ? 'opacity-50' : ''}">
        <div class="min-w-0 grow"><p class="text-ink-muted"><strong class="text-ink">${esc(p.author)}</strong> · ${f.dateTime(p.createdAt)}</p>
        <p class="post-body" dir="auto">${esc(p.body)}</p></div>
        <button type="button" class="btn btn-ghost py-1 text-sm" data-post-id="${esc(p.id)}" data-status="${p.status}">${p.status === 'hidden' ? 'הצגה' : 'הסתרה'}</button>
      </li>`).join('')}</ul>` : 'אין תגובות בדיון';
  } catch (err) { row.firstElementChild.textContent = err.message; }
});

// ===== תחזית =====
const dayRow = (d = {}, i = 0) => `
  <div class="grid items-end gap-2 rounded-xl border border-line p-3 sm:grid-cols-[9rem_10rem_5rem_5rem_1fr_auto]" data-row>
    <div><label class="mbe-1 block text-sm" for="fd-${i}">תאריך</label><input id="fd-${i}" type="date" name="date" class="field" value="${esc(d.date || '')}"></div>
    <div><label class="mbe-1 block text-sm" for="fi-${i}">מצב</label><select id="fi-${i}" name="icon" class="field">
      ${Object.entries(ICONS).map(([v, l]) => `<option value="${v}" ${d.icon === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div><label class="mbe-1 block text-sm" for="fx-${i}">מקס׳ °</label><input id="fx-${i}" type="number" name="max" class="field" value="${d.max ?? ''}" inputmode="numeric"></div>
    <div><label class="mbe-1 block text-sm" for="fn-${i}">מינ׳ °</label><input id="fn-${i}" type="number" name="min" class="field" value="${d.min ?? ''}" inputmode="numeric"></div>
    <div><label class="mbe-1 block text-sm" for="ft-${i}">הערה (לא חובה)</label><input id="ft-${i}" name="text" class="field" maxlength="200" value="${esc(d.text || '')}"></div>
    <button type="button" class="btn btn-ghost" data-remove aria-label="הסרת היום">✕</button>
  </div>`;
let rowSeq = 0;
function setDays(days) {
  $('fc-days').innerHTML = days.map((d) => dayRow(d, rowSeq++)).join('');
}
function fillFromToday() {
  const t = israelDate();
  setDays(Array.from({ length: 5 }, (_, i) => ({ date: addDays(t, i), icon: 'sun' })));
}
async function loadImsLocations(current) {
  try {
    const { locations } = await (await fetch('/api/ims?action=locations')).json();
    $('ims-loc').innerHTML = (locations || []).map((l) => `<option value="${l.id}" ${l.id === current ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
  } catch { $('ims-loc').innerHTML = '<option>שמ״י לא זמין כרגע</option>'; }
}
$('ims-loc').addEventListener('change', async () => {
  try {
    await post('setImsLocation', { id: $('ims-loc').value });
    toast(`נבחר: ${$('ims-loc').selectedOptions[0].text}`);
  } catch (e) { toast(e.message); }
});
$('ims-load').addEventListener('click', async () => {
  try {
    const d = await (await fetch(`/api/ims?lid=${encodeURIComponent($('ims-loc').value)}`)).json();
    if (d.source !== 'ims') throw new Error(d.error || 'שמ״י לא זמין כרגע');
    $('fc-headline').value = d.days[0]?.text || '';
    setDays(d.days.slice(0, 7).map((x) => ({ date: x.date, icon: x.icon, min: x.min, max: x.max, text: x.desc })));
    $('fc-status').textContent = 'נטענה תחזית שמ״י – אפשר לערוך ואז ללחוץ "שמירה ופרסום"';
  } catch (e) { toast(e.message); }
});

async function loadForecast() {
  try {
    const { forecast, imsLocation } = await apiGet('forecast');
    loadImsLocations(imsLocation);
    $('fc-headline').value = forecast?.headline || '';
    if (forecast?.days?.length) setDays(forecast.days); else fillFromToday();
    $('fc-status').textContent = forecast?.updatedAt ? `עודכן לאחרונה: ${f.dateTime(forecast.updatedAt)}` : 'עדיין לא פורסמה תחזית';
  } catch (e) { toast(e.message); }
}
$('fc-add').addEventListener('click', () => {
  if ($('fc-days').children.length >= 7) return toast('אפשר עד 7 ימים');
  const last = [...$('fc-days').querySelectorAll('[name=date]')].at(-1)?.value;
  $('fc-days').insertAdjacentHTML('beforeend', dayRow({ date: last ? addDays(last, 1) : israelDate(), icon: 'sun' }, rowSeq++));
  $('fc-days').lastElementChild.querySelector('input').focus();
});
$('fc-fill').addEventListener('click', fillFromToday);
$('fc-days').addEventListener('click', (e) => {
  if (e.target.closest('[data-remove]')) {
    e.target.closest('[data-row]').remove();
    $('fc-add').focus();
  }
});
async function saveForecast(fc) {
  $('fc-status').textContent = 'שומר…';
  try {
    const { forecast } = await post('saveForecast', { forecast: fc });
    $('fc-status').textContent = `✔ התחזית פורסמה (${f.dateTime(forecast.updatedAt)})`;
    toast('התחזית עודכנה באתר');
  } catch (e) { $('fc-status').textContent = e.message; }
}
$('fc-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const days = [...$('fc-days').querySelectorAll('[data-row]')].map((r) => Object.fromEntries(
    ['date', 'icon', 'max', 'min', 'text'].map((k) => [k, r.querySelector(`[name=${k}]`).value]),
  ));
  saveForecast({ headline: $('fc-headline').value, days });
});
$('fc-clear').addEventListener('click', () => {
  if (!confirm('להסיר את התחזית מדף הבית?')) return;
  $('fc-headline').value = '';
  setDays([]);
  saveForecast({ headline: '', days: [] });
});

// ===== רשימת תפוצה =====
let subscriberCount = 0;
async function loadMail() {
  try {
    const d = await apiGet('subscribers');
    subscriberCount = d.users.filter((u) => u.subscribed).length;
    $('m-send').textContent = `שליחה לכל הרשומים (${subscriberCount})`;
    $('m-send').disabled = subscriberCount === 0;
    const w = $('mail-warning');
    if (!d.mail.provider) {
      w.hidden = false;
      w.innerHTML = '<p class="font-bold">⚠️ לא הוגדר שירות מייל</p><p class="text-ink-muted">צריך להגדיר RESEND_API_KEY (או BREVO_API_KEY) – ראו DEPLOY_RENDER.md.</p>';
    } else if (!d.mail.canSendToAll) {
      w.hidden = false;
      w.innerHTML = `<p class="font-bold">⚠️ כרגע אפשר לשלוח רק אלייך (${esc(d.me)})</p>
        <p class="mbs-1 text-ink-muted">בחשבון Resend חינמי בלי דומיין, מיילים לכתובות אחרות נחסמים. כדי לשלוח לכל הרשומים:
        לאמת דומיין ב-Resend ולהגדיר MAIL_FROM, או לעבור ל-Brevo (חינם, אפשר לאמת כתובת Gmail). הפירוט ב-DEPLOY_RENDER.md.</p>`;
    } else w.hidden = true;

    $('users').innerHTML = d.users.map((u) => `<tr class="border-bs border-line">
      <td class="p-3">${esc(u.name)}${u.role === 'admin' ? ' <span class="cat-badge" style="--tone:#7c3aed">מנהל</span>' : ''}</td>
      <td class="p-3" dir="ltr" style="text-align:end">${esc(u.email)}</td>
      <td class="p-3 num">${f.dateTime(u.createdAt)}</td>
      <td class="p-3">${u.subscribed ? '<span class="cat-badge" style="--tone:#15803d">רשום/ה</span>' : '<span class="text-ink-muted">לא</span>'}</td>
    </tr>`).join('') || '<tr><td colspan="4" class="p-4 text-ink-muted">עדיין אין משתמשים רשומים</td></tr>';

    $('mailings').innerHTML = d.mailings.map((m) => `<li class="card flex flex-wrap justify-between gap-2 py-3">
      <span><strong dir="auto">${esc(m.subject)}</strong> <span class="text-sm text-ink-muted">· ${f.dateTime(m.sentAt)}</span></span>
      <span class="text-sm">${m.status === 'sending' ? '⏳ בשליחה…' : `✔ נשלח ל-${m.sent} מתוך ${m.recipients}${m.failed ? ` · ${m.failed} נכשלו` : ''}`}</span>
    </li>`).join('') || '<li class="text-ink-muted">עדיין לא נשלחו מיילים</li>';
  } catch (e) { toast(e.message); }
}

function mailData() {
  const subject = $('m-subject').value.trim();
  const body = $('m-body').value.trim();
  if (subject.length < 2) { $('m-status').textContent = 'נא למלא נושא'; $('m-subject').focus(); return null; }
  if (body.length < 2) { $('m-status').textContent = 'נא לכתוב תוכן'; $('m-body').focus(); return null; }
  return { subject, body };
}
$('m-test').addEventListener('click', async () => {
  const d = mailData(); if (!d) return;
  $('m-status').textContent = 'שולח בדיקה…';
  try { await post('sendMailing', { ...d, test: true }); $('m-status').textContent = '✔ מייל בדיקה נשלח אלייך'; }
  catch (e) { $('m-status').textContent = e.message; }
});
$('mail-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = mailData(); if (!d) return;
  if (!confirm(`לשלוח את "${d.subject}" ל-${subscriberCount} רשומים?`)) return;
  $('m-send').disabled = true;
  $('m-status').textContent = 'שולח…';
  try {
    const r = await post('sendMailing', d);
    $('m-status').textContent = `✔ השליחה התחילה ל-${r.queued} רשומים. הסטטוס יתעדכן ברשימה למטה.`;
    $('m-subject').value = ''; $('m-body').value = '';
    loadMail();
    setTimeout(loadMail, Math.min(60_000, 2000 + r.queued * 600));
  } catch (err) { $('m-status').textContent = err.message; }
  finally { $('m-send').disabled = subscriberCount === 0; }
});

initShell();
gate();
window.addEventListener('auth-change', gate);
