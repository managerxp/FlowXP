/*
 * Runs after `vite build`. AI and search crawlers mostly do not run JavaScript, and dist/index.html is an empty
 * <div id="root">. This loads every public page from the sitemap in headless Chrome and saves the finished HTML as
 * dist/<route>/index.html, so crawlers read the real text, titles and JSON-LD. The app still starts on top of it
 * (createRoot replaces the content), so visitors see no difference.
 *
 * The empty shell is kept as dist/app.html: nginx serves it for the signed-in app and any address with no saved page
 * (deploy/nginx.conf). Needs Chrome: set CHROME_PATH if it is not in a standard place. Skips quietly if none is found,
 * so a build on a machine without Chrome still works (the site is then the plain app, as before).
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p));
// app.html is made even without Chrome: nginx falls back to it for every /app address.
copyFileSync(path.join(dist, 'index.html'), path.join(dist, 'app.html'));
if (!CHROME) { console.warn('prerender: no Chrome found, skipped'); process.exit(0); }

const shell = readFileSync(path.join(dist, 'app.html'));
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"success":false,"message":"Not signed in"}'); return; }   // the pages are public: nobody is signed in
  const file = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (file.startsWith(dist) && path.extname(file) && existsSync(file)) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file)); return; }
  if (path.extname(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(shell);   // any page address: the app shell
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const routes = (process.env.ONLY ? [process.env.ONLY] : [...readFileSync(path.join(root, 'public/sitemap.xml'), 'utf8').matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]));
const dump = (route) => new Promise((resolve, reject) => {
  const p = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', `--user-data-dir=${path.join(tmpdir(), 'fx-prerender')}`, '--virtual-time-budget=8000', '--enable-logging=stderr', '--dump-dom', base + route], { stdio: ['ignore', 'pipe', process.env.DEBUG ? 'inherit' : 'ignore'] });
  let out = ''; p.stdout.on('data', (d) => { out += d; });
  p.on('close', () => (out.includes('</html>') ? resolve(out) : reject(new Error('empty page'))));
});

let ok = 0;
for (const route of routes) {
  try {
    const html = await dump(route);
    if (!/<h1[\s>]/.test(html)) { writeFileSync(path.join(tmpdir(), 'fx-prerender-fail.html'), html); throw new Error('no <h1> rendered'); }
    const dir = route === '/' ? dist : path.join(dist, route);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'index.html'), '<!doctype html>\n' + html);
    ok++; console.log('prerendered', route);
  } catch (e) { console.warn('prerender FAILED', route, e.message); }
}
server.close();
console.log(`prerender: ${ok}/${routes.length} pages`);
