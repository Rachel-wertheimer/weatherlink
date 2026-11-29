// שרת הפקה (Render / כל שרת Node): מגיש את האתר הבנוי מ-dist/ ומריץ את פונקציות api/.
// הרצה: npm run build && npm start   (פורט מ-PORT, ברירת מחדל 3000)
import http from 'node:http';
import { promises as fs, createReadStream } from 'node:fs';
import path from 'node:path';

try { process.loadEnvFile?.('.env'); } catch { /* אין .env – משתני הסביבה מגיעים מהשרת */ }
process.env.NODE_ENV ||= 'production';

const API_ROUTES = ['weather', 'forum', 'auth', 'admin', 'forecast', 'ims'];
const ROUTES = Object.fromEntries(await Promise.all(
  API_ROUTES.map(async (r) => [`/api/${r}`, (await import(`./api/${r}.js`)).default]),
));

const ROOT = path.resolve('dist');
const PORT = Number(process.env.PORT) || 3000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, '.' + rel);
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; } // מניעת path traversal
  let target = file;
  try {
    const st = await fs.stat(target);
    if (st.isDirectory()) target = path.join(target, 'index.html');
    await fs.access(target);
  } catch {
    // כתובת בלי סיומת → נסה .html (למשל /forum → forum.html)
    if (!path.extname(file)) {
      try { await fs.access(file + '.html'); target = file + '.html'; } catch { target = null; }
    } else target = null;
  }
  if (!target) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS });
    res.end('<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>לא נמצא</title><p style="font-family:Arial;padding:2rem">הדף לא נמצא. <a href="/">לדף הבית</a></p>');
    return;
  }
  const ext = path.extname(target);
  const cache = target.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': cache, ...SECURITY_HEADERS });
  if (req.method === 'HEAD') return res.end();
  createReadStream(target).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const handler = ROUTES[url.pathname];
    if (handler) {
      req.query = Object.fromEntries(url.searchParams);
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (obj) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(obj));
      };
      return await handler(req, res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    await serveStatic(req, res, url.pathname);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('שגיאת שרת');
  }
});

server.listen(PORT, () => console.log(`האתר רץ על http://localhost:${PORT}`));
