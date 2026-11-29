// תפריט העדפות נגישות – כלי נוחות בלבד (לא "תוסף הנגשה"):
// מחליף מחלקות על <html> ושומר ב-localStorage. לא משנה תוכן, alt או ARIA של הדף.
// קיצור מקשים: Alt+A (מזוהה לפי e.code כדי לעבוד גם במקלדת עברית).

const OPTIONS = [
  { cls: 'a11y-text-lg', label: 'הגדלת טקסט', group: 'text' },
  { cls: 'a11y-text-xl', label: 'הגדלת טקסט מרבית', group: 'text' },
  { cls: 'a11y-contrast', label: 'ניגודיות גבוהה' },
  { cls: 'a11y-spacing', label: 'ריווח שורות ומילים' },
  { cls: 'a11y-links', label: 'הדגשת קישורים' },
  { cls: 'a11y-no-motion', label: 'עצירת אנימציות' },
];

const load = () => { try { return JSON.parse(localStorage.getItem('a11y-prefs') || '{}'); } catch { return {}; } };
const save = (p) => localStorage.setItem('a11y-prefs', JSON.stringify(p));

export function mountA11yWidget(root) {
  const prefs = load();
  root.innerHTML = `
    <div class="no-print fixed inset-be-4 inset-s-4 z-50">
      <button id="a11y-btn" type="button" aria-expanded="false" aria-controls="a11y-panel"
        class="flex items-center gap-2 rounded-full bg-primary-700 px-4 py-3 font-bold text-white shadow-lg hover:bg-primary-900">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="4" r="2"/><path d="M4 8h16v2h-5v12h-2v-6h-2v6H9V10H4z"/></svg>
        <span>נגישות</span>
      </button>
      <div id="a11y-panel" hidden role="group" aria-labelledby="a11y-title"
        class="absolute inset-be-16 inset-s-0 w-72 rounded-xl border border-line bg-surface p-4 text-ink shadow-xl">
        <h2 id="a11y-title" class="mbe-2 text-lg font-bold">נגישות ותצוגה</h2>
        <ul class="space-y-1">
          <li><button type="button" data-theme-toggle aria-pressed="${document.documentElement.dataset.theme === 'dark'}"
              class="w-full rounded-md border border-line px-3 py-2 text-start aria-pressed:bg-primary-700 aria-pressed:text-white">🌙 מצב כהה</button></li>
          ${OPTIONS.map((o) => `<li><button type="button" data-cls="${o.cls}" aria-pressed="${!!prefs[o.cls]}"
              class="w-full rounded-md border border-line px-3 py-2 text-start aria-pressed:bg-primary-700 aria-pressed:text-white">${o.label}</button></li>`).join('')}
        </ul>
        <div class="mbs-3 flex justify-between gap-2 text-sm">
          <button type="button" id="a11y-reset" class="underline">איפוס</button>
          <a href="/accessibility.html" class="text-accent underline">הצהרת נגישות</a>
        </div>
      </div>
    </div>`;

  const btn = root.querySelector('#a11y-btn');
  const panel = root.querySelector('#a11y-panel');
  const setOpen = (open) => {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) panel.querySelector('button')?.focus();
  };
  btn.addEventListener('click', () => setOpen(panel.hidden));

  panel.addEventListener('click', (e) => {
    const tb = e.target.closest('[data-theme-toggle]');
    if (tb) {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem('theme', next);
      tb.setAttribute('aria-pressed', String(next === 'dark'));
      window.dispatchEvent(new CustomEvent('themechange', { detail: next }));
      return;
    }
    const b = e.target.closest('[data-cls]');
    if (!b) return;
    const cls = b.dataset.cls;
    const on = !prefs[cls];
    const opt = OPTIONS.find((o) => o.cls === cls);
    if (on && opt.group) {
      for (const o of OPTIONS.filter((x) => x.group === opt.group && x.cls !== cls)) {
        prefs[o.cls] = false;
        document.documentElement.classList.remove(o.cls);
        panel.querySelector(`[data-cls="${o.cls}"]`).setAttribute('aria-pressed', 'false');
      }
    }
    prefs[cls] = on;
    document.documentElement.classList.toggle(cls, on);
    b.setAttribute('aria-pressed', String(on));
    save(prefs);
  });

  root.querySelector('#a11y-reset').addEventListener('click', () => {
    for (const o of OPTIONS) {
      prefs[o.cls] = false;
      document.documentElement.classList.remove(o.cls);
      panel.querySelector(`[data-cls="${o.cls}"]`).setAttribute('aria-pressed', 'false');
    }
    save(prefs);
  });

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyA') { e.preventDefault(); setOpen(panel.hidden); }
    if (e.key === 'Escape' && !panel.hidden) { setOpen(false); btn.focus(); }
  });
}
