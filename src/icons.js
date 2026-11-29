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
  arrowBack: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'), // "חזרה" ב-RTL מצביע ימינה
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  calendar: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  mail: svg('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>'),
  moon: svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'),
  sunSmall: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>'),
};

/** איור גדול ל-Hero לפי מצב: sun / moon / cloud / rain */
export function heroArt(kind) {
  const sun = `<g class="anim-spin"><circle cx="60" cy="60" r="22" fill="#fcd34d"/>
    ${Array.from({ length: 12 }, (_, i) => `<rect x="58" y="16" width="4" height="12" rx="2" fill="#fde68a" transform="rotate(${i * 30} 60 60)"/>`).join('')}</g>`;
  const moon = `<path d="M78 34a28 28 0 1 0 8 40 22 22 0 0 1-8-40z" fill="#e0e7ff"/>
    <circle cx="66" cy="62" r="3" fill="#c7d2fe"/><circle cx="58" cy="76" r="2" fill="#c7d2fe"/>`;
  const cloud = (x, y, s, o = 1) => `<g class="anim-drift" opacity="${o}" transform="translate(${x} ${y}) scale(${s})">
    <path d="M20 50h52a16 16 0 0 0 0-32 24 24 0 0 0-45-6A18 18 0 0 0 20 50z" fill="#fff"/></g>`;
  const drops = [44, 62, 80, 98].map((x, i) =>
    `<line class="anim-drop" style="animation-delay:${i * 0.25}s" x1="${x}" y1="98" x2="${x - 4}" y2="110" stroke="#93c5fd" stroke-width="4" stroke-linecap="round"/>`).join('');

  const body = {
    sun,
    moon,
    cloud: `<g transform="translate(-6 -10)">${sun}</g>${cloud(18, 46, 1, 0.95)}`,
    rain: `${cloud(10, 30, 1.15, 0.9)}${drops}`,
    overcast: `${cloud(4, 26, 1.0, 0.75)}${cloud(22, 44, 1.05, 0.95)}`,
    storm: `${cloud(10, 30, 1.15, 0.85)}<path d="M66 92 56 112h10l-6 16 18-24H66l6-12z" fill="#fde047"/>${drops}`,
  }[kind] || sun;
  return `<svg aria-hidden="true" viewBox="0 0 130 130" class="h-full w-full">${body}</svg>`;
}
