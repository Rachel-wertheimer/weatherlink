# העלאה ל-Render + התראות במייל על דיווחים

## חלק א – מפתח למיילים (Resend, חינם, 2 דקות)

1. נרשמים ב-[resend.com](https://resend.com) **עם כתובת המייל שבה רוצים לקבל את הדיווחים**.
2. בתפריט בוחרים **API Keys ← Create API Key** (מספיקה הרשאת Sending access) ומעתיקים את המפתח. הוא מתחיל ב-`re_`.

> בחשבון Resend חינמי בלי דומיין אפשר לשלוח מיילים **רק לכתובת שאיתה נרשמתם**. זה בדיוק מה שצריך כאן: הדיווחים מגיעים אלייך.

## חלק ב – העלאה ל-Render

1. נכנסים ל-[render.com](https://render.com) ונרשמים עם GitHub.
2. בוחרים **New ← Blueprint** ← מחברים את הריפו `weatherlink`. Render קורא את הקובץ `render.yaml` ומגדיר הכול לבד.
3. Render יבקש למלא את משתני הסביבה:

| משתנה | מה לשים | חובה? |
|---|---|---|
| `REPORT_EMAIL` | המייל שלך (אותו מייל שאיתו נרשמת ל-Resend) | למיילים |
| `RESEND_API_KEY` | המפתח מ-Resend (`re_...`) | למיילים |
| `WEATHERLINK_API_KEY` | מפתח WeatherLink v2 | לנתונים אמיתיים |
| `WEATHERLINK_API_SECRET` | הסוד של WeatherLink | לנתונים אמיתיים |
| `WEATHERLINK_STATION_ID` | מזהה התחנה | לנתונים אמיתיים |

שדה שנשאר ריק לא שובר את האתר. בלי מפתחות WeatherLink האתר מציג "מצב דמו", ובלי מפתח Resend הדיווחים נשמרים בקובץ בלי לשלוח מייל.

4. לוחצים **Apply**. הבנייה לוקחת כ-2–3 דקות.
5. מקבלים כתובת כמו `https://weatherlink-il.onrender.com`, ואותה שולחים למי שרוצים שיראה.

**בלי Blueprint (ידני):** New ← Web Service ← הריפו, ואז ממלאים:
- **Build Command:** `npm ci --include=dev && npm run build`
- **Start Command:** `npm start`
- **Environment:** את המשתנים מהטבלה, ובנוסף `NODE_ENV=production`

## ⚠️ חשוב לדעת על התוכנית החינמית

- **ההודעות בפורום נמחקות** בכל עדכון קוד ובכל פעם שהשרת "נרדם". ב-Render החינמי אין דיסק קבוע, והשרת נרדם אחרי 15 דקות בלי גולשים. **בשביל דמו להראות למישהו זה בסדר גמור.**
- **הכניסה הראשונה אחרי שינה איטית**, כ-30–50 שניות, ואחר כך האתר מהיר.
- **כדי שההודעות יישמרו לתמיד** יש שתי אפשרויות:
  1. **Google Sheets** (חינם, מומלץ): להקים לפי [FORUM_SETUP.md](FORUM_SETUP.md) ולהוסיף ב-Render את `VITE_FORUM_URL`. בשיטה הזו מגדירים את המייל בתוך `Code.gs` (`REPORT_EMAIL`).
  2. **דיסק קבוע ב-Render** (בתשלום, תוכנית Starter): Settings ← Disks ← Mount path ‏`/var/data`, ומוסיפים `FORUM_XLSX=/var/data/forum.xlsx`.

## בדיקה שהמייל עובד

נכנסים לפורום באתר, פותחים דיון ולוחצים **דיווח**. תוך כמה שניות אמור להגיע מייל עם תוכן ההודעה וכפתור "מעבר לדיון".
אם המייל לא הגיע: ב-Render נכנסים ל-**Logs** ומחפשים `report email failed`. שם מופיעה הסיבה.

## הרצה מקומית כמו בשרת

```bash
npm run build
npm start        # http://localhost:3000
```
