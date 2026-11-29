// גרף קווי SVG קל משקל: ציר אחד, קווים של 2px, גריד מאופק,
// ריחוף עם קו אנכי + tooltip, ניווט מקלדת בחצים, ותצוגת טבלה נגישה.
import { time, n } from './format.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};

function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
  return ticks;
}

/**
 * @param {HTMLElement} host
 * @param {{title:string, unit:string, digits?:number, data:Array, series:Array<{key:string,label:string,color:string}>}} cfg
 */
export function lineChart(host, cfg) {
  const { title, unit, digits = 1, data, series } = cfg;
  const id = `chart-${series[0].key}`;
  host.innerHTML = '';
  host.className = 'card chart';

  const h = document.createElement('h3');
  h.className = 'text-lg font-bold';
  h.id = `${id}-title`;
  h.textContent = title;
  host.appendChild(h);

  // מקרא – רק כשיש יותר מסדרה אחת
  if (series.length > 1) {
    const lg = document.createElement('ul');
    lg.className = 'mbs-1 flex gap-4 text-sm text-ink-muted';
    lg.setAttribute('aria-label', 'מקרא');
    for (const s of series) {
      lg.insertAdjacentHTML('beforeend',
        `<li class="flex items-center gap-1.5"><span aria-hidden="true" style="display:inline-block;width:14px;height:3px;border-radius:2px;background:${s.color}"></span>${s.label}</li>`);
    }
    host.appendChild(lg);
  }

  const wrap = document.createElement('div');
  wrap.dir = 'ltr'; // ציר הזמן נקרא משמאל לימין – מוסכמה מספרית
  wrap.style.position = 'relative';
  wrap.className = 'mbs-2';
  host.appendChild(wrap);

  const values = data.flatMap((d) => series.map((s) => d[s.key])).filter((v) => v != null);
  const last = data.at(-1);
  const summary = series.map((s) => `${s.label} כעת ${n(last?.[s.key], digits)} ${unit}`).join(', ');
  const minV = Math.min(...values), maxV = Math.max(...values);

  const W = 560, H = 220, m = { t: 12, r: 44, b: 26, l: 8 };
  const svg = el('svg', {
    viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: '0',
    'aria-label': `${title}. טווח ${n(minV, digits)} עד ${n(maxV, digits)} ${unit}. ${summary}. ניתן לנווט בחצים.`,
  }, wrap);

  const ticks = niceTicks(minV, maxV);
  const y0 = ticks[0], y1 = ticks.at(-1);
  const t0 = data[0].t, t1 = data.at(-1).t;
  const X = (t) => m.l + ((t - t0) / (t1 - t0 || 1)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);

  // גריד + ציר Y (בצד ימין, קרוב לעין בקריאה מימין לשמאל)
  for (const tv of ticks) {
    el('line', { x1: m.l, x2: W - m.r, y1: Y(tv), y2: Y(tv), stroke: 'var(--grid)', 'stroke-width': 1 }, svg);
    const tx = el('text', { x: W - m.r + 6, y: Y(tv) + 4, 'font-size': 12, fill: 'var(--ink-muted)' }, svg);
    tx.textContent = n(tv, Number.isInteger(tv) ? 0 : 1);
  }
  // ציר X: כל 6 שעות עגולות
  for (const d of data) {
    const dt = new Date(d.t);
    if (dt.getMinutes() === 0 && dt.getHours() % 6 === 0) {
      const tx = el('text', { x: X(d.t), y: H - 6, 'font-size': 12, fill: 'var(--ink-muted)', 'text-anchor': 'middle' }, svg);
      tx.textContent = time(d.t);
    }
  }

  for (const s of series) {
    const valid = data.filter((d) => d[s.key] != null);
    const pts = valid.map((d) => `${X(d.t).toFixed(1)},${Y(d[s.key]).toFixed(1)}`);
    // מילוי שטח עדין מתחת לקו – רק בגרף חד-סדרתי
    if (cfg.area && series.length === 1 && valid.length) {
      const gid = `${id}-grad`;
      const defs = el('defs', {}, svg);
      const lg = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      el('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': 0.28 }, lg);
      el('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0 }, lg);
      const base = (H - m.b).toFixed(1);
      el('polygon', { points: `${X(valid[0].t).toFixed(1)},${base} ${pts.join(' ')} ${X(valid.at(-1).t).toFixed(1)},${base}`, fill: `url(#${gid})` }, svg);
    }
    el('polyline', { points: pts.join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
  }
  // תוויות ישירות בתחילת הקווים (זהות לא מבוססת צבע בלבד), עם הרחקה למניעת חפיפה
  if (series.length > 1) {
    const first = data.find((d) => series.every((s) => d[s.key] != null));
    if (first) {
      const labels = series
        .map((s) => ({ s, y: Y(first[s.key]) - 10 }))
        .sort((a, b) => a.y - b.y);
      for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 15);
      for (const { s, y } of labels) {
        const lt = el('text', {
          x: m.l + 2, y: Math.max(m.t + 10, y), 'font-size': 12, 'font-weight': 700, fill: 'var(--ink)',
          stroke: 'var(--surface)', 'stroke-width': 4, 'paint-order': 'stroke', 'stroke-linejoin': 'round',
        }, svg);
        lt.textContent = s.label;
      }
    }
  }

  // שכבת ריחוף
  const cross = el('line', { y1: m.t, y2: H - m.b, stroke: 'var(--ink-muted)', 'stroke-width': 1, 'stroke-dasharray': '3 3', visibility: 'hidden' }, svg);
  const dots = series.map((s) => el('circle', { r: 5, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' }, svg));
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  wrap.appendChild(tip);
  const live = document.createElement('p');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  host.appendChild(live);

  let idx = data.length - 1;
  const show = (i, announce) => {
    idx = Math.max(0, Math.min(data.length - 1, i));
    const d = data[idx];
    const x = X(d.t);
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    series.forEach((s, k) => {
      if (d[s.key] == null) return dots[k].setAttribute('visibility', 'hidden');
      dots[k].setAttribute('cx', x); dots[k].setAttribute('cy', Y(d[s.key])); dots[k].setAttribute('visibility', 'visible');
    });
    const text = `${time(d.t)} · ` + series.map((s) => `${series.length > 1 ? s.label + ' ' : ''}${n(d[s.key], digits)} ${unit}`).join(' · ');
    tip.textContent = text;
    tip.hidden = false;
    const rect = svg.getBoundingClientRect();
    const scale = rect.width / W;
    const topV = Math.max(...series.map((s) => d[s.key] ?? -Infinity));
    tip.style.left = `${Math.min(Math.max(x * scale, 70), rect.width - 70)}px`;
    tip.style.top = `${Y(topV) * scale}px`;
    if (announce) live.textContent = text;
  };
  const hide = () => {
    cross.setAttribute('visibility', 'hidden');
    dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
    tip.hidden = true;
  };

  svg.addEventListener('pointermove', (e) => {
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const t = t0 + ((px - m.l) / (W - m.l - m.r)) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(data[i].t - t) < Math.abs(data[best].t - t)) best = i;
    show(best, false);
  });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('focus', () => show(idx, true));
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 4 : 1;
    if (e.key === 'ArrowLeft') show(idx - step, true);
    else if (e.key === 'ArrowRight') show(idx + step, true);
    else if (e.key === 'Home') show(0, true);
    else if (e.key === 'End') show(data.length - 1, true);
    else if (e.key === 'Escape') hide();
    else return;
    e.preventDefault();
  });

  // תצוגת טבלה (נגישות + קוראי מסך): נתון שעתי
  const det = document.createElement('details');
  det.className = 'mbs-3 text-sm';
  const hourly = data.filter((d) => new Date(d.t).getMinutes() === 0);
  det.innerHTML = `<summary class="cursor-pointer font-medium text-accent">הצגת הנתונים כטבלה</summary>
    <div class="mbs-2 max-h-64 overflow-auto">
      <table class="w-full text-start">
        <caption class="sr-only">${title} – ערכים שעתיים</caption>
        <thead><tr><th scope="col" class="text-start p-1">שעה</th>${series.map((s) => `<th scope="col" class="text-start p-1">${s.label} (${unit})</th>`).join('')}</tr></thead>
        <tbody>${hourly.map((d) => `<tr class="border-bs border-line"><td class="p-1 num">${time(d.t)}</td>${series.map((s) => `<td class="p-1 num">${n(d[s.key], digits)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>`;
  host.appendChild(det);
}

/** מצפן רוח קטן; החץ מצביע לכיוון שאליו הרוח נושבת */
export function compass(host, dir, label) {
  const rot = dir == null ? 0 : dir + 180;
  host.innerHTML = `
  <svg width="92" height="92" viewBox="0 0 100 100" role="img" aria-label="${label}">
    <circle cx="50" cy="50" r="44" fill="none" stroke="var(--line)" stroke-width="2"/>
    <text x="50" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink-muted)">צ</text>
    <text x="50" y="94" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink-muted)">ד</text>
    <text x="90" y="54" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink-muted)">מז</text>
    <text x="10" y="54" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink-muted)">מע</text>
    <g transform="rotate(${rot} 50 50)" ${dir == null ? 'opacity="0.3"' : ''}>
      <path d="M50 22 L58 56 L50 50 L42 56 Z" fill="var(--c-wind)"/>
      <line x1="50" y1="50" x2="50" y2="76" stroke="var(--c-wind)" stroke-width="3" stroke-linecap="round"/>
    </g>
  </svg>`;
}
