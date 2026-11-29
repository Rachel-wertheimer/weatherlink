import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import handler from './api/weather.js';

// בפיתוח מקומי: מריץ את אותה פונקציית השרת (api/weather.js) כ-middleware,
// כך שהמפתחות נשארים בצד השרת גם ב-npm run dev.
function weatherApiDev() {
  return {
    name: 'weather-api-dev',
    configureServer(server) {
      server.middlewares.use('/api/weather', async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        req.query = Object.fromEntries(url.searchParams);
        res.status = (code) => { res.statusCode = code; return res; };
        res.json = (obj) => {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(obj));
        };
        await handler(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [tailwindcss(), weatherApiDev()],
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
