// אייקונים דקורטיביים (aria-hidden). המידע תמיד מופיע גם כטקסט.
const svg = (body, vb = '0 0 24 24') =>
  `<svg aria-hidden="true" focusable="false" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const icons = {
  temp: svg('<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>'),
  hum: svg('<path d="M12 2.7s-6 6.6-6 11.3a6 6 0 0 0 12 0C18 9.3 12 2.7 12 2.7z"/>'),
  wind: svg('<path d="M3 8h10a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h7"/>'),
  rain: svg('<path d="M16 13V21M8 13v8M12 15v8"/><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'),
  bar: svg('<circle cx="12" cy="13" r="8"/><path d="M12 13l3-3"/><path d="M9 3h6"/>'),
  chat: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  pin: svg('<path d="M12 17v5"/><path d="M9 3h6l-1 7 4 3H6l4-3z"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  flag: svg('<path d="M4 22V4"/><path d="M4 4h13l-2 4 2 4H4"/>'),
  arrowBack: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  calendar: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  mail: svg('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>'),
  pinMap: svg('<path d="M12 22s7-6.3 7-12a7 7 0 0 0-14 0c0 5.7 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>'),
  chevron: svg('<path d="m6 9 6 6 6-6"/>'),
  moon: svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'),
  sunSmall: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>'),
};

// ===== דמויות מזג אוויר חמודות (עם פרצופים) =====
const INK = '#334155';
const blush = (x1, x2, y) =>
  `<ellipse cx="${x1}" cy="${y}" rx="4.5" ry="2.6" fill="#fb7185" opacity=".55"/><ellipse cx="${x2}" cy="${y}" rx="4.5" ry="2.6" fill="#fb7185" opacity=".55"/>`;

/** פרצוף לענן במצב רוח מסוים (קואורדינטות מקומיות של הענן) */
function cloudFace(mood) {
  const eyes = mood === 'sleepy'
    ? `<path d="M34 34q3 3 6 0M50 34q3 3 6 0" stroke="${INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
    : `<circle cx="37" cy="33" r="2.8" fill="${INK}"/><circle cx="53" cy="33" r="2.8" fill="${INK}"/><circle cx="38" cy="32" r=".9" fill="#fff"/><circle cx="54" cy="32" r=".9" fill="#fff"/>`;
  const mouth = {
    happy: `<path d="M40 40q5 5 10 0" stroke="${INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
    calm: `<path d="M41 41h8" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`,
    sad: `<path d="M40 43q5-4 10 0" stroke="${INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
    wow: `<ellipse cx="45" cy="42" rx="2.6" ry="3.2" fill="${INK}"/>`,
    sleepy: `<path d="M42 41q3 2 6 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  }[mood] || '';
  const brows = mood === 'wow' ? `<path d="M32 27l8 3M58 27l-8 3" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>` : '';
  return `${brows}${eyes}${mouth}${blush(30, 60, 39)}`;
}

function cloud(x, y, s, { fill = '#fff', opacity = 1, mood = null, drift = true } = {}) {
  return `<g ${drift ? 'class="anim-drift"' : ''} opacity="${opacity}"><g transform="translate(${x} ${y}) scale(${s})">
    <path d="M20 50h52a16 16 0 0 0 0-32 24 24 0 0 0-45-6A18 18 0 0 0 20 50z" fill="${fill}"/>
    ${mood ? cloudFace(mood) : ''}</g></g>`;
}

function sun(cx = 62, cy = 58, r = 26, face = true) {
  return `<g class="anim-spin">
      ${Array.from({ length: 12 }, (_, i) => `<rect x="${cx - 2.5}" y="${cy - r - 16}" width="5" height="11" rx="2.5" fill="#fde68a" transform="rotate(${i * 30} ${cx} ${cy})"/>`).join('')}
    </g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#fcd34d"/><circle cx="${cx - 7}" cy="${cy - 8}" r="${r * 0.55}" fill="#fde68a" opacity=".6"/>
    ${face ? `<path d="M${cx - 13} ${cy - 2}q4-5 8 0M${cx + 5} ${cy - 2}q4-5 8 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <path d="M${cx - 8} ${cy + 7}q8 8 16 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>${blush(cx - 15, cx + 15, cy + 5)}` : ''}`;
}

const drops = (y = 98) => [44, 62, 80, 98].map((x, i) =>
  `<path class="anim-drop" style="animation-delay:${i * 0.25}s" d="M${x} ${y}q-3 6 0 8q3-2 0-8z" fill="#93c5fd"/>`).join('');

/** איור לפי מצב: sun / moon / cloud (מעונן חלקית) / overcast / rain / storm */
export function heroArt(kind, { face = true } = {}) {
  const f = (m) => (face ? m : null);
  const body = {
    sun: sun(65, 65, 28, face),
    moon: `<path d="M84 30a32 32 0 1 0 12 44 26 26 0 0 1-12-44z" fill="#e0e7ff"/>
      ${face ? `<path d="M60 64q3 3 6 0M74 62q3 3 6 0" stroke="${INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M65 74q3 2 6 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>${blush(56, 84, 70)}` : ''}
      <text x="96" y="30" font-size="13" font-weight="700" fill="#e0e7ff" font-family="Rubik,sans-serif">z</text>
      <text x="106" y="20" font-size="10" font-weight="700" fill="#e0e7ff" opacity=".7" font-family="Rubik,sans-serif">z</text>`,
    cloud: `${sun(48, 46, 20, false)}${cloud(22, 44, 1.05, { mood: f('happy') })}`,
    overcast: `${cloud(2, 22, 0.95, { fill: '#e2e8f0', opacity: 0.9, drift: false })}${cloud(22, 40, 1.08, { mood: f('calm') })}`,
    rain: `${cloud(12, 26, 1.15, { fill: '#f1f5f9', mood: f('sad') })}${drops()}`,
    storm: `${cloud(12, 26, 1.15, { fill: '#cbd5e1', mood: f('wow') })}<path d="M70 86 60 104h10l-6 18 18-24H72l6-12z" fill="#fde047" stroke="#ca8a04" stroke-width="1.5" stroke-linejoin="round"/>${drops(100)}`,
  }[kind] || sun(65, 65, 28, face);
  return `<svg aria-hidden="true" focusable="false" viewBox="0 0 130 130" class="h-full w-full overflow-visible">${body}</svg>`;
}

/** נוף גבעות דקורטיבי לתחתית ה-Hero – הצבעים מגיעים ממשתני CSS לפי מצב השמיים */
export function landscape() {
  const tree = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-1.5" y="0" width="3" height="10" rx="1.5" fill="var(--trunk)"/><circle cx="0" cy="-4" r="8" fill="var(--tree)"/><circle cx="-5" cy="0" r="5.5" fill="var(--tree)"/><circle cx="5" cy="0" r="5.5" fill="var(--tree)"/></g>`;
  const house = (x, y) => `<g transform="translate(${x} ${y})"><rect x="0" y="0" width="22" height="16" rx="2" fill="var(--house)"/><path d="M-3 1 11-11 25 1z" fill="var(--roof)"/><rect x="8" y="6" width="6" height="10" rx="1" fill="var(--door)"/><rect x="16" y="4" width="4" height="4" rx="1" fill="var(--window)"/></g>`;
  return `<svg aria-hidden="true" focusable="false" class="landscape" viewBox="0 0 1440 220" preserveAspectRatio="none">
    <path d="M0 120 C 180 60, 360 70, 520 105 S 860 160, 1040 110 S 1320 60, 1440 90 V220 H0z" fill="var(--hill-back)"/>
    <path d="M0 160 C 220 120, 420 130, 640 158 S 1000 200, 1200 160 S 1380 130, 1440 140 V220 H0z" fill="var(--hill-front)"/>
    ${tree(170, 128, 1.2)}${tree(205, 132, 0.9)}${house(1080, 140)}${tree(1140, 146, 1.1)}${tree(760, 158, 1)}${tree(1300, 128, 1.3)}
  </svg>`;
}
