import { initShell } from '../shell.js';
import { icons } from '../icons.js';
import { api, getMode, CATEGORIES, catById } from './api.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ===== עזרי תצוגה =====
const rtf = new Intl.RelativeTimeFormat('he', { numeric: 'auto' });
function ago(t) {
  const s = (t - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, sec] of units) if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), u);
  return 'עכשיו';
}
function fullDate(t) {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}
const timeEl = (t) => `<time datetime="${new Date(t).toISOString()}" title="${fullDate(t)}">${ago(t)}</time>`;

// צבעי אווטאר – כולם כהים מספיק לטקסט לבן (≥4.5:1)
const AVATAR = ['#4338ca', '#0f766e', '#b45309', '#be185d', '#6d28d9', '#0369a1', '#15803d', '#b91c1c'];
function avatar(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `<span class="avatar" style="background:${AVATAR[h % AVATAR.length]}" aria-hidden="true">${esc([...String(name).trim()][0] || '?')}</span>`;
}
const badge = (catId) => { const c = catById(catId); return `<span class="cat-badge" style="--tone:${c.tone}">${c.name}</span>`; };

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.style.opacity = '1';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.style.opacity = '0'), 3500);
}

// ===== ניתוב (hash) =====
// #/?c=reports&q=גשם&s=new&p=2   |   #/t/<id>?p=2
function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  const m = path.match(/^\/t\/(.+)$/);
  return m ? { name: 'thread', id: decodeURIComponent(m[1]), ...params } : { name: 'list', ...params };
}
const listHref = (o) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v && !(k === 'p' && +v === 1) && !(k === 's' && v === 'activity')) p.set(k, v);
  const s = p.toString();
  return `#/${s ? '?' + s : ''}`;
};

function pagination(page, pages, hrefFor) {
  if (pages <= 1) return '';
  const nums = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...nums].sort((a, b) => a - b);
  let out = '', prev = 0;
  for (const n of sorted) {
    if (n - prev > 1) out += '<li aria-hidden="true" class="px-2 text-ink-muted">…</li>';
    out += `<li><a href="${hrefFor(n)}" class="inline-grid h-10 min-w-10 place-items-center rounded-full px-3 font-bold ${n === page ? 'bg-[var(--ink)] text-[var(--surface)]' : 'hover:bg-[var(--surface-2)]'}"
      ${n === page ? 'aria-current="page"' : ''} aria-label="עמוד ${n}">${n}</a></li>`;
    prev = n;
  }
  return `<nav aria-label="עימוד" class="mbs-6"><ul class="flex flex-wrap items-center justify-center gap-1">
    ${page > 1 ? `<li><a class="btn btn-ghost" href="${hrefFor(page - 1)}">הקודם</a></li>` : ''}
    ${out}
    ${page < pages ? `<li><a class="btn btn-ghost" href="${hrefFor(page + 1)}">הבא</a></li>` : ''}
  </ul></nav>`;
}

const skeleton = (n = 4) => `<div aria-hidden="true" class="space-y-3">${'<div class="card h-24 animate-pulse"></div>'.repeat(n)}</div>
  <p class="sr-only" role="status">טוען…</p>`;

function focusHeading() {
  const h = view.querySelector('h2');
  if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
}

// ===== תצוגת רשימה =====
async function renderList(r) {
  const page = +r.p || 1, category = r.c || '', q = r.q || '', sort = r.s || 'activity';
  const catName = category ? catById(category).name : 'כל הדיונים';
  document.title = `${catName} – פורום – מזג האוויר עכשיו`;

  view.innerHTML = `
    <h2 class="text-2xl font-bold">${esc(catName)}</h2>
    <form id="search-form" role="search" class="mbs-4 flex flex-wrap gap-2">
      <div class="relative grow">
        <label for="q" class="sr-only">חיפוש בפורום</label>
        <span class="pointer-events-none absolute inset-s-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted">${icons.search}</span>
        <input id="q" name="q" type="search" class="field ps-10" placeholder="חיפוש בכותרות ובתוכן…" value="${esc(q)}">
      </div>
      <label for="sort" class="sr-only">מיון</label>
      <select id="sort" name="s" class="field w-auto">
        <option value="activity" ${sort === 'activity' ? 'selected' : ''}>פעילות אחרונה</option>
        <option value="new" ${sort === 'new' ? 'selected' : ''}>החדשים ביותר</option>
        <option value="replies" ${sort === 'replies' ? 'selected' : ''}>הכי הרבה תגובות</option>
      </select>
      <button class="btn btn-primary" type="submit">חיפוש</button>
    </form>
    <ul class="mbs-3 flex flex-wrap gap-2" aria-label="סינון לפי קטגוריה">
      <li><a href="${listHref({ q, s: sort })}" class="btn btn-ghost py-1.5 text-sm" ${!category ? 'aria-current="true" style="background:var(--ink);color:var(--surface)"' : ''}>הכול</a></li>
      ${CATEGORIES.map((c) => `<li><a href="${listHref({ c: c.id, q, s: sort })}" class="btn btn-ghost py-1.5 text-sm"
        ${category === c.id ? `aria-current="true" style="background:${c.tone};color:#fff;border-color:${c.tone}"` : ''}>${c.name}</a></li>`).join('')}
    </ul>
    <div id="list-body" class="mbs-5">${skeleton()}</div>`;

  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    location.hash = listHref({ c: category, q: $('q').value.trim(), s: $('sort').value });
  });
  $('sort').addEventListener('change', () => (location.hash = listHref({ c: category, q, s: $('sort').value })));

  try {
    const res = await api.listThreads({ category, q, sort, page });
    const body = $('list-body');
    if (!res.items.length) {
      body.innerHTML = `<div class="card text-center"><p class="text-lg font-bold">${q ? 'לא נמצאו דיונים מתאימים' : 'עדיין אין דיונים כאן'}</p>
        <p class="mbs-1 text-ink-muted">אפשר לפתוח דיון חדש בכפתור "דיון חדש".</p></div>`;
      return;
    }
    body.innerHTML = `
      <p class="mbe-3 text-sm text-ink-muted" role="status">${res.total.toLocaleString('he-IL')} דיונים · עמוד ${res.page} מתוך ${res.pages}</p>
      <ul class="space-y-3">
        ${res.items.map((t) => `
        <li>
          <article class="card thread-card relative flex gap-4" aria-labelledby="th-${esc(t.id)}">
            ${avatar(t.author)}
            <div class="min-w-0 grow">
              <div class="flex flex-wrap items-center gap-2">
                ${t.pinned ? `<span class="cat-badge" style="--tone:#d97706"><span class="sr-only">דיון </span>נעוץ</span>` : ''}
                ${badge(t.category)}
              </div>
              <h3 id="th-${esc(t.id)}" class="mbs-1 text-lg font-bold leading-hebrew-tight" dir="auto">
                <a href="#/t/${encodeURIComponent(t.id)}" class="after:absolute after:inset-0 hover:text-accent">${esc(t.title)}</a>
              </h3>
              <p class="mbs-1 line-clamp-2 text-ink-muted" dir="auto">${esc(t.preview)}</p>
              <p class="mbs-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                <span>${esc(t.author)} · ${timeEl(t.createdAt)}</span>
                <span class="flex items-center gap-1"><span class="inline-block h-4 w-4">${icons.chat}</span>${t.replies} תגובות</span>
                <span>פעילות אחרונה ${timeEl(t.lastActivity)}</span>
              </p>
            </div>
          </article>
        </li>`).join('')}
      </ul>
      ${pagination(res.page, res.pages, (n) => listHref({ c: category, q, s: sort, p: n }))}`;
  } catch (err) {
    $('list-body').innerHTML = `<div class="card" role="alert"><p class="font-bold">לא הצלחנו לטעון את הדיונים</p><p class="text-ink-muted">${esc(err.message)}</p></div>`;
  }
}

// ===== תצוגת דיון =====
async function renderThread(r) {
  const page = +r.p || 1;
  view.innerHTML = skeleton(3);
  let res;
  try {
    res = await api.getThread({ id: r.id, page });
  } catch (err) {
    view.innerHTML = `<div class="card" role="alert"><h2 class="text-xl font-bold">הדיון לא נמצא</h2>
      <p class="text-ink-muted">${esc(err.message)}</p><a class="btn btn-ghost mbs-3" href="#/">חזרה לפורום</a></div>`;
    focusHeading();
    return;
  }
  const t = res.thread;
  document.title = `${t.title} – פורום – מזג האוויר עכשיו`;
  const locked = t.status === 'locked';
  const offset = (res.page - 1) * 20;
  const author = localStorage.getItem('forum-author') || '';

  const post = (p, num) => `
    <article class="card flex gap-4" id="post-${esc(p.id)}" aria-label="תגובה ${num} מאת ${esc(p.author)}">
      ${avatar(p.author)}
      <div class="min-w-0 grow">
        <p class="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span><strong class="text-base">${esc(p.author)}</strong> <span class="text-ink-muted">· ${timeEl(p.createdAt)}</span></span>
          <span class="flex items-center gap-2 text-ink-muted">
            <span class="num">#${num}</span>
            <button type="button" class="flex items-center gap-1 rounded-full px-2 py-1 hover:bg-[var(--surface-2)]" data-report="post" data-id="${esc(p.id)}">
              <span class="inline-block h-4 w-4">${icons.flag}</span>דיווח<span class="sr-only"> על תגובה ${num}</span>
            </button>
          </span>
        </p>
        <div class="post-body mbs-2" dir="auto">${esc(p.body)}</div>
      </div>
    </article>`;

  view.innerHTML = `
    <nav aria-label="פירורי לחם" class="text-sm">
      <ol class="flex flex-wrap items-center gap-1 text-ink-muted">
        <li><a href="#/" class="hover:text-accent underline">פורום</a></li>
        <li aria-hidden="true">›</li>
        <li><a href="${listHref({ c: t.category })}" class="hover:text-accent underline">${catById(t.category).name}</a></li>
      </ol>
    </nav>
    <article class="card mbs-3 overflow-hidden p-0" aria-labelledby="thread-title">
      <div class="p-6" style="background:linear-gradient(135deg,color-mix(in oklab,${catById(t.category).tone} 12%,var(--surface)),var(--surface))">
        <div class="flex flex-wrap items-center gap-2">${t.pinned ? '<span class="cat-badge" style="--tone:#d97706">נעוץ</span>' : ''}${badge(t.category)}${locked ? '<span class="cat-badge" style="--tone:#64748b">נעול</span>' : ''}</div>
        <h2 id="thread-title" class="mbs-2 text-3xl font-bold leading-hebrew-tight" dir="auto">${esc(t.title)}</h2>
        <div class="mbs-4 flex items-center gap-3">
          ${avatar(t.author)}
          <p class="text-sm"><strong class="text-base">${esc(t.author)}</strong><br><span class="text-ink-muted">${timeEl(t.createdAt)}</span></p>
          <button type="button" class="ms-auto flex items-center gap-1 rounded-full px-2 py-1 text-sm text-ink-muted hover:bg-[var(--surface-2)]" data-report="thread" data-id="${esc(t.id)}">
            <span class="inline-block h-4 w-4">${icons.flag}</span>דיווח<span class="sr-only"> על הדיון</span>
          </button>
        </div>
      </div>
      <div class="post-body border-bs border-line p-6 text-lg" dir="auto">${esc(t.body)}</div>
    </article>

    <section aria-labelledby="replies-title" class="mbs-8">
      <h3 id="replies-title" class="text-xl font-bold">${res.total ? `${res.total.toLocaleString('he-IL')} תגובות` : 'אין עדיין תגובות'}</h3>
      ${res.pages > 1 ? `<p class="text-sm text-ink-muted">עמוד ${res.page} מתוך ${res.pages}</p>` : ''}
      <div class="mbs-3 space-y-3">${res.items.map((p, i) => post(p, offset + i + 1)).join('')}</div>
      ${pagination(res.page, res.pages, (n) => `#/t/${encodeURIComponent(t.id)}${n > 1 ? '?p=' + n : ''}`)}
    </section>

    <section aria-labelledby="reply-title" class="card mbs-8">
      <h3 id="reply-title" class="text-xl font-bold">הוספת תגובה</h3>
      ${locked ? '<p class="mbs-2 text-ink-muted">הדיון נעול ולא ניתן להגיב בו.</p>' : `
      <form id="reply-form" class="mbs-3 space-y-4" novalidate>
        <div>
          <label for="r-author" class="mbe-1 block font-medium">שם <span aria-hidden="true">*</span></label>
          <input id="r-author" name="author" class="field sm:max-w-xs" required maxlength="40" autocomplete="nickname" value="${esc(author)}" aria-describedby="r-author-err">
          <p id="r-author-err" class="field-error mbs-1" hidden></p>
        </div>
        <div>
          <label for="r-body" class="mbe-1 block font-medium">תגובה <span aria-hidden="true">*</span></label>
          <textarea id="r-body" name="body" rows="4" class="field leading-hebrew" required maxlength="5000" dir="auto" aria-describedby="r-body-err"></textarea>
          <p id="r-body-err" class="field-error mbs-1" hidden></p>
        </div>
        <div class="sr-only" aria-hidden="true"><label for="r-website">אתר</label><input id="r-website" name="website" tabindex="-1" autocomplete="off"></div>
        <p id="r-status" class="field-error" role="alert"></p>
        <button type="submit" class="btn btn-primary">שליחת תגובה</button>
      </form>`}
    </section>`;

  focusHeading();
  if (r.focus === 'last') view.querySelector('section[aria-labelledby="replies-title"] article:last-of-type')?.scrollIntoView({ block: 'center' });

  const form = $('reply-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = { threadId: t.id, author: form.author.value, body: form.body.value, website: form.website.value };
    if (!checkFields([['r-author', data.author, 2, 'נא למלא שם (2 תווים לפחות)'], ['r-body', data.body, 2, 'נא לכתוב תגובה']])) return;
    if (data.website) return; // ספאם
    await submit(form, $('r-status'), async () => {
      await api.reply(data);
      localStorage.setItem('forum-author', data.author.trim());
      toast('התגובה פורסמה');
      const last = Math.max(1, Math.ceil((res.total + 1) / 20));
      const target = `#/t/${encodeURIComponent(t.id)}?p=${last}&focus=last`;
      if (location.hash === target) route(); else location.hash = target;
    });
  });
}

// ===== טפסים =====
function checkFields(list) {
  let firstBad = null;
  for (const [id, value, min, msg] of list) {
    const input = $(id), err = $(`${id}-err`);
    const bad = !value || value.trim().length < min;
    input.setAttribute('aria-invalid', String(bad));
    err.hidden = !bad;
    err.textContent = bad ? msg : '';
    if (bad && !firstBad) firstBad = input;
  }
  firstBad?.focus();
  return !firstBad;
}
async function submit(form, statusEl, fn) {
  const btn = form.querySelector('[type=submit]');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'שולח…';
  statusEl.textContent = '';
  try {
    await fn();
  } catch (err) {
    statusEl.textContent = err.message || 'אירעה שגיאה, נסו שוב';
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

function initNewThreadDialog() {
  const dlg = $('new-thread-dialog');
  const form = $('new-thread-form');
  const opener = $('new-thread-btn');
  $('nt-category').innerHTML = `<option value="">בחירת קטגוריה…</option>` +
    CATEGORIES.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');

  opener.addEventListener('click', () => {
    form.author.value ||= localStorage.getItem('forum-author') || '';
    const r = parseRoute();
    if (r.name === 'list' && r.c) form.category.value = r.c;
    dlg.showModal();
    (form.author.value ? form.title : form.author).focus();
  });
  dlg.addEventListener('close', () => opener.focus());
  dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const count = $('nt-body-count');
  form.body.addEventListener('input', () => (count.textContent = `${form.body.value.length.toLocaleString('he-IL')} / 5,000`));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = { author: form.author.value, category: form.category.value, title: form.title.value, body: form.body.value, website: form.website.value };
    if (!checkFields([
      ['nt-author', data.author, 2, 'נא למלא שם (2 תווים לפחות)'],
      ['nt-category', data.category, 1, 'נא לבחור קטגוריה'],
      ['nt-title-in', data.title, 4, 'נא למלא כותרת (4 תווים לפחות)'],
      ['nt-body', data.body, 2, 'נא לכתוב תוכן'],
    ])) return;
    if (data.website) return;
    await submit(form, $('nt-status'), async () => {
      const { id } = await api.createThread(data);
      localStorage.setItem('forum-author', data.author.trim());
      form.reset();
      count.textContent = '0 / 5,000';
      dlg.close();
      toast('הדיון נפתח בהצלחה');
      location.hash = `#/t/${encodeURIComponent(id)}`;
    });
  });
}

// דיווח למנהל
view.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-report]');
  if (!b) return;
  if (!confirm('לדווח למנהל על התוכן הזה?')) return;
  try {
    await api.report({ type: b.dataset.report, targetId: b.dataset.id });
    toast('תודה! הדיווח נשלח למנהל');
  } catch (err) {
    toast(err.message || 'הדיווח לא נשלח, נסו שוב');
  }
});

function renderCatNav() {
  const r = parseRoute();
  const cur = r.name === 'list' ? r.c || '' : '';
  $('cat-nav').innerHTML = [{ id: '', name: 'כל הדיונים', tone: 'var(--ink-muted)' }, ...CATEGORIES].map((c) => `
    <li><a href="${listHref({ c: c.id })}" class="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-[var(--surface-2)] ${cur === c.id && r.name === 'list' ? 'font-bold bg-[var(--surface-2)]' : ''}"
      ${cur === c.id && r.name === 'list' ? 'aria-current="page"' : ''}>
      <span class="h-2.5 w-2.5 rounded-full" style="background:${c.tone}" aria-hidden="true"></span>${c.name}</a></li>`).join('');
}

let first = true;
function route() {
  const r = parseRoute();
  renderCatNav();
  const p = r.name === 'thread' ? renderThread(r) : renderList(r);
  if (!first && r.name === 'list') p.then(focusHeading);
  if (!first && r.focus !== 'last') window.scrollTo({ top: document.querySelector('#view').offsetTop - 80 });
  first = false;
}

initShell();
getMode().then(({ mode, file }) => {
  const b = $('mode-badge');
  if (mode === 'demo') b.textContent = 'מצב דמו – ההודעות נשמרות רק בדפדפן שלך';
  else if (mode === 'excel') b.textContent = `שמירה מקומית לקובץ Excel: ${file}`;
  b.hidden = mode === 'sheets';
});
initNewThreadDialog();
window.addEventListener('hashchange', route);
route();
