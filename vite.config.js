import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

// בהרצה מקומית (dev + preview): מריץ את פונקציות השרת שב-api/ כ-middleware,
// כך שהמפתחות נשארים בצד השרת והנתונים נשמרים לקובץ Excel מקומי.
const API_ROUTES = ['weather', 'forum', 'auth', 'admin', 'forecast', 'ims'];

export default defineConfig(async ({ mode }) => {
  // טוענים את .env לפני ייבוא פונקציות השרת (חלקן קוראות משתנים בזמן הטעינה)
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  const handlers = Object.fromEntries(await Promise.all(
    API_ROUTES.map(async (r) => [`/api/${r}`, (await import(`./api/${r}.js`)).default]),
  ));

  const mount = (server) => {
    for (const [route, handler] of Object.entries(handlers)) {
      server.middlewares.use(route, async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        req.query = Object.fromEntries(url.searchParams);
        res.status = (code) => { res.statusCode = code; return res; };
        res.json = (obj) => {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(obj));
        };
        await handler(req, res);
      });
    }
  };

  return {
    plugins: [tailwindcss(), { name: 'local-api', configureServer: mount, configurePreviewServer: mount }],
    server: { watch: { ignored: ['**/data/**'] } }, // שמירת הקובץ לא מרעננת את הדף
    build: {
      rollupOptions: {
        input: {
          main: resolve(import.meta.dirname, 'index.html'),
          history: resolve(import.meta.dirname, 'history.html'),
          forum: resolve(import.meta.dirname, 'forum.html'),
          admin: resolve(import.meta.dirname, 'admin.html'),
          accessibility: resolve(import.meta.dirname, 'accessibility.html'),
        },
      },
    },
  };
});
