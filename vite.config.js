import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import weatherHandler from './api/weather.js';
import forumHandler from './api/forum.js';

// בהרצה מקומית (dev + preview): מריץ את פונקציות השרת שב-api/ כ-middleware,
// כך שהמפתחות נשארים בצד השרת והפורום נשמר לקובץ Excel מקומי.
const ROUTES = { '/api/weather': weatherHandler, '/api/forum': forumHandler };

function apiMiddleware(server) {
  for (const [route, handler] of Object.entries(ROUTES)) {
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
}

const localApi = () => ({
  name: 'local-api',
  configureServer: apiMiddleware,
  configurePreviewServer: apiMiddleware,
});

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [tailwindcss(), localApi()],
    server: {
      // שמירת הקובץ לא מרעננת את הדף
      watch: { ignored: ['**/data/**'] },
    },
    build: {
      rollupOptions: {
        input: {
          main: resolve(import.meta.dirname, 'index.html'),
          accessibility: resolve(import.meta.dirname, 'accessibility.html'),
          forum: resolve(import.meta.dirname, 'forum.html'),
        },
      },
    },
  };
});
