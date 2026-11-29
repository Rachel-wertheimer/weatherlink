// רכיבים משותפים לכל הדפים: כותרת וניווט, התחברות/הרשמה, תפריט משתמש, אייקונים, תפריט נגישות
import './style.css';
import { icons } from './icons.js';
import { mountA11yWidget } from './a11y-widget.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (!el.firstElementChild) el.innerHTML = icons[el.dataset.icon] || '';
  });
}

export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('p');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    t.setAttribute('aria-live', 'polite');
    t.className = 'pointer-events-none fixed inset-be-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-slate-900 px-5 py-2.5 font-medium text-white shadow-xl transition-opacity opacity-0';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.style.opacity = '1';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.style.opacity = '0'), 3500);
}

// ===== API =====
export async function apiPost(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: 'השרת לא זמין כרגע' }));
  if (j.error) throw new Error(j.error);
  return j;
}

// ===== מצב התחברות =====
let user = null;
let authAvailable = true;
const authReady = fetch('/api/auth?action=me', { cache: 'no-store' })
  .then((r) => r.json())
  .then((j) => { user = j.user || null; })
  .catch(() => { authAvailable = false; });

export async function getUser() { await authReady; return user; }
function setUser(u) {
  user = u;
  if (u?.name && !localStorage.getItem('forum-author')) localStorage.setItem('forum-author', u.name);
  renderAuthSlot();
  renderNav();
  window.dispatchEvent(new CustomEvent('auth-change', { detail: u }));
}

// ===== כותרת וניווט =====
const NAV = [
  { id: 'home', href: '/', label: 'עכשיו' },
  { id: 'forecast', href: '/#forecast', label: 'תחזית' },
  { id: 'history', href: '/history.html', label: 'היסטוריה' },
  { id: 'forum', href: '/forum.html', label: 'פורום' },
];

function renderHeader() {
  const h = document.getElementById('site-header');
  if (!h) return;
  h.innerHTML = `
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
      <a href="/" class="flex items-center gap-2 font-display text-xl font-extrabold">
        <img src="/favicon.svg" alt="" width="32" height="32">
        <span>מזג האוויר <span class="text-accent">עכשיו</span></span>
      </a>
      <nav aria-label="ניווט ראשי" class="order-3 w-full overflow-x-auto md:order-none md:w-auto">
        <ul id="nav-list" class="flex gap-1 whitespace-nowrap text-sm"></ul>
      </nav>
      <div id="auth-slot" class="relative no-print min-h-10"></div>
    </div>`;
  renderNav();
}

function renderNav() {
  const ul = document.getElementById('nav-list');
  if (!ul) return;
  const page = document.getElementById('site-header').dataset.page;
  const items = [...NAV, ...(user?.role === 'admin' ? [{ id: 'admin', href: '/admin.html', label: 'ניהול' }] : [])];
  ul.innerHTML = items.map((n) =>
    `<li><a class="nav-link inline-block" href="${n.href}" ${n.id === page ? 'aria-current="page"' : ''}>${n.label}</a></li>`).join('');
}

function renderAuthSlot() {
  const slot = document.getElementById('auth-slot');
  if (!slot) return;
  if (!user) {
    slot.innerHTML = `<button type="button" id="auth-open" class="btn btn-primary text-sm">
      <span class="inline-block h-5 w-5" aria-hidden="true">${icons.user}</span>התחברות / הרשמה</button>`;
    slot.querySelector('#auth-open').addEventListener('click', () => openAuth('login'));
    return;
  }
  const initial = [...user.name.trim()][0] || '?';
  slot.innerHTML = `
    <button type="button" id="user-btn" class="btn btn-ghost py-1.5 ps-1.5 text-sm" aria-expanded="false" aria-controls="user-menu">
      <span class="avatar h-8 w-8 text-sm" style="background:#4338ca" aria-hidden="true">${esc(initial)}</span>
      <span class="max-w-32 truncate">${esc(user.name)}</span>
      <span class="sr-only">– תפריט החשבון</span>
    </button>
    <div id="user-menu" hidden class="absolute inset-e-0 top-full z-50 mbs-2 w-72 rounded-2xl border border-line bg-surface p-3 text-ink shadow-xl">
      <p class="px-2 text-sm text-ink-muted" dir="ltr" style="text-align:end">${esc(user.email)}</p>
      <ul class="mbs-2 space-y-1">
        ${user.role === 'admin' ? `<li><a href="/admin.html" class="block rounded-lg px-3 py-2 font-medium hover:bg-[var(--surface-2)]">⚙️ ניהול האתר</a></li>` : ''}
        <li><button type="button" id="sub-toggle" aria-pressed="${user.subscribed}" class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start hover:bg-[var(--surface-2)]">
          <span>קבלת עדכונים ותחזיות במייל</span>
          <span class="rounded-full px-2 py-0.5 text-xs font-bold ${user.subscribed ? 'bg-emerald-600 text-white' : 'bg-[var(--surface-2)] text-ink-muted'}">${user.subscribed ? 'פעיל' : 'כבוי'}</span>
        </button></li>
        <li><button type="button" id="logout-btn" class="w-full rounded-lg px-3 py-2 text-start hover:bg-[var(--surface-2)]">התנתקות</button></li>
      </ul>
    </div>`;
  const btn = slot.querySelector('#user-btn');
  const menu = slot.querySelector('#user-menu');
  const setOpen = (open) => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  btn.addEventListener('click', () => setOpen(menu.hidden));
  document.addEventListener('click', (e) => { if (!slot.contains(e.target)) setOpen(false); });
  slot.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { setOpen(false); btn.focus(); } });

  slot.querySelector('#sub-toggle').addEventListener('click', async () => {
    try {
      const { user: u } = await apiPost('/api/auth', { action: 'subscription', subscribed: !user.subscribed });
      setUser(u);
      toast(u.subscribed ? 'נרשמת לעדכונים במייל' : 'הוסרת מרשימת התפוצה');
      document.getElementById('user-btn')?.focus();
    } catch (err) { toast(err.message); }
  });
  slot.querySelector('#logout-btn').addEventListener('click', async () => {
    await apiPost('/api/auth', { action: 'logout' }).catch(() => {});
    setUser(null);
    toast('התנתקת בהצלחה');
    document.getElementById('auth-open')?.focus();
  });
}

// ===== חלון התחברות / הרשמה =====
let dialog;
function buildAuthDialog() {
  dialog = document.createElement('dialog');
  dialog.className = 'modal';
  dialog.setAttribute('aria-labelledby', 'auth-title');
  dialog.innerHTML = `
    <div class="p-6">
      <div class="flex items-start justify-between gap-3">
        <h2 id="auth-title" class="text-2xl font-bold">ברוכים הבאים</h2>
        <button type="button" class="btn btn-ghost px-3" data-close aria-label="סגירה">✕</button>
      </div>
      <div role="tablist" aria-label="התחברות או הרשמה" class="mbs-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-2)] p-1">
        <button type="button" role="tab" id="tab-login" aria-controls="panel-login" class="rounded-full py-2 font-bold aria-selected:bg-[var(--surface)] aria-selected:shadow">התחברות</button>
        <button type="button" role="tab" id="tab-register" aria-controls="panel-register" class="rounded-full py-2 font-bold aria-selected:bg-[var(--surface)] aria-selected:shadow">הרשמה</button>
      </div>

      <form id="panel-login" role="tabpanel" aria-labelledby="tab-login" class="mbs-5 space-y-4" novalidate>
        <div><label for="li-email" class="mbe-1 block font-medium">מייל</label>
          <input id="li-email" name="email" type="email" dir="ltr" class="field" autocomplete="email" required></div>
        <div><label for="li-pass" class="mbe-1 block font-medium">סיסמה</label>
          <input id="li-pass" name="password" type="password" dir="ltr" class="field" autocomplete="current-password" required></div>
        <p class="field-error" role="alert" data-err></p>
        <button type="submit" class="btn btn-primary w-full">התחברות</button>
      </form>

      <form id="panel-register" role="tabpanel" aria-labelledby="tab-register" class="mbs-5 space-y-4" novalidate hidden>
        <div><label for="rg-name" class="mbe-1 block font-medium">שם</label>
          <input id="rg-name" name="name" class="field" autocomplete="name" maxlength="40" required></div>
        <div><label for="rg-email" class="mbe-1 block font-medium">מייל</label>
          <input id="rg-email" name="email" type="email" dir="ltr" class="field" autocomplete="email" required></div>
        <div><label for="rg-pass" class="mbe-1 block font-medium">סיסמה</label>
          <input id="rg-pass" name="password" type="password" dir="ltr" class="field" autocomplete="new-password" minlength="8" aria-describedby="rg-pass-hint" required>
          <p id="rg-pass-hint" class="mbs-1 text-sm text-ink-muted">לפחות 8 תווים</p></div>
        <label class="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" name="subscribe" class="mbs-1.5 h-5 w-5 shrink-0 accent-[var(--accent)]">
          <span>אני מאשר/ת לקבל עדכונים ותחזיות במייל. אפשר להסיר את עצמי בכל עת.</span>
        </label>
        <p class="field-error" role="alert" data-err></p>
        <button type="submit" class="btn btn-primary w-full">הרשמה</button>
      </form>
    </div>`;
  document.body.appendChild(dialog);

  const tabs = { login: dialog.querySelector('#tab-login'), register: dialog.querySelector('#tab-register') };
  const panels = { login: dialog.querySelector('#panel-login'), register: dialog.querySelector('#panel-register') };
  dialog.selectTab = (name, focus = false) => {
    for (const k of Object.keys(tabs)) {
      const on = k === name;
      tabs[k].setAttribute('aria-selected', String(on));
      tabs[k].tabIndex = on ? 0 : -1;
      panels[k].hidden = !on;
    }
    if (focus) tabs[name].focus();
  };
  for (const [k, t] of Object.entries(tabs)) {
    t.addEventListener('click', () => { dialog.selectTab(k); panels[k].querySelector('input').focus(); });
    t.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        dialog.selectTab(k === 'login' ? 'register' : 'login', true);
      }
    });
  }
  dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => document.getElementById('user-btn')?.focus() || document.getElementById('auth-open')?.focus());

  const handle = (form, action) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('[data-err]');
    const btn = form.querySelector('[type=submit]');
    const data = Object.fromEntries(new FormData(form));
    if (action === 'register') data.subscribe = form.subscribe.checked;
    err.textContent = '';
    if (!authAvailable) { err.textContent = 'ההתחברות זמינה רק כשהאתר רץ עם השרת (npm run dev / Render)'; return; }
    btn.disabled = true;
    try {
      const { user: u } = await apiPost('/api/auth', { action, ...data });
      form.reset();
      dialog.close();
      setUser(u);
      toast(action === 'register' ? `נרשמת בהצלחה, ${u.name}!` : `שלום ${u.name}, התחברת בהצלחה`);
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false;
    }
  });
  handle(panels.login, 'login');
  handle(panels.register, 'register');
}

export function openAuth(tab = 'login') {
  if (!dialog) buildAuthDialog();
  dialog.selectTab(tab);
  dialog.showModal();
  dialog.querySelector(`#panel-${tab} input`).focus();
}

// ===== אתחול =====
export function initShell({ onThemeChange } = {}) {
  renderHeader();
  renderAuthSlot();
  authReady.then(() => { renderAuthSlot(); renderNav(); window.dispatchEvent(new CustomEvent('auth-change', { detail: user })); });
  fillIcons();
  mountA11yWidget(document.getElementById('a11y-root'));
  if (onThemeChange) window.addEventListener('themechange', onThemeChange);
}
