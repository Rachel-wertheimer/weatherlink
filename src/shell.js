// רכיבים משותפים לכל הדפים: מצב כהה, אייקונים, תפריט נגישות
import './style.css';
import { icons } from './icons.js';
import { mountA11yWidget } from './a11y-widget.js';

export function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (!el.firstElementChild) el.innerHTML = icons[el.dataset.icon] || '';
  });
}

export function initShell({ onThemeChange } = {}) {
  fillIcons();
  mountA11yWidget(document.getElementById('a11y-root'));

  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const icon = document.getElementById('theme-icon');
  const sync = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    btn.setAttribute('aria-pressed', String(dark));
    if (icon) icon.innerHTML = dark ? icons.moon : icons.sunSmall;
  };
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
    sync();
    onThemeChange?.();
  });
  sync();
}
