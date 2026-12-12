/* A benchmark for the plate reader: generated photos of plates in hard conditions, each read and scored. Run: node scripts/plateBench.mjs [count] [--fast]. Real photos are better; put them in a folder and pass --dir <folder> with files named like KA01AB1234_anything.jpg. */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { readPlate } from '../src/modules/ai/plateOcr.js';

let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const STATES = ['KA', 'MH', 'DL', 'TS', 'AP', 'TN', 'KL', 'UP', 'GJ', 'RJ', 'WB', 'HR', 'PB', 'MP', 'BR', 'OD'];
const L = 'ABCDEFGHJKLMNPRSTUVWXY';
const plateText = () => `${pick(STATES)}${String(1 + Math.floor(rnd() * 99)).padStart(2, '0')}${L[Math.floor(rnd() * L.length)]}${L[Math.floor(rnd() * L.length)]}${String(Math.floor(rnd() * 10000)).padStart(4, '0')}`;
const FONTS = ['Arial', 'Verdana', 'Tahoma', 'Courier New', 'Segoe UI'];

const CONDITIONS = {
  clean: {}, small: { pw: 190 }, far: { pw: 120 }, dark: { dark: 0.35 }, glare: { glare: true }, tilt: { angle: 8 }, shear: { shear: 0.25 },
  lowcontrast: { low: true }, dirty: { dirt: true }, shadow: { shadow: true }, yellow: { bg: '#ffd400' }, twoline: { two: true }, blur: { blur: 2.2 }, night: { dark: 0.25, glare: true }, ev: { bg: '#2e8b57', fg: '#fff' }
};

const scene = async (text, c) => {
  const W = 1600, H = 1200, pw = c.pw ?? 340, two = c.two, ph = Math.round(pw * (two ? 0.55 : 0.27));
  const px = Math.round(W * (0.3 + rnd() * 0.3)), py = Math.round(H * (0.45 + rnd() * 0.3));
  const bg = c.bg ?? '#fff', fg = c.fg ?? '#111', font = pick(FONTS);
  const lines = two ? [text.slice(0, 4), text.slice(4)] : [text];
  const size = Math.round(ph * (two ? 0.34 : 0.5));
  const body = lines.map((t, i) => `<text x="${px + pw / 2}" y="${py + ph * (two ? 0.42 + i * 0.4 : 0.68)}" font-family="${font}" font-weight="bold" font-size="${size}" text-anchor="middle" fill="${fg}">${t}</text>`).join('');
  let grille = ''; for (let i = 0; i < 40; i++) grille += `<rect x="${200 + i * 30}" y="480" width="14" height="150" fill="#222"/>`;
  const dirt = c.dirt ? Array.from({ length: 60 }, () => `<circle cx="${px + rnd() * pw}" cy="${py + rnd() * ph}" r="${1 + rnd() * 3}" fill="#6b5a3a" opacity="0.6"/>`).join('') : '';
  const shadow = c.shadow ? `<rect x="${px}" y="${py}" width="${pw * 0.45}" height="${ph}" fill="#000" opacity="0.45"/>` : '';
  const glare = c.glare ? `<radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><ellipse cx="${px + pw * 0.7}" cy="${py + ph * 0.4}" rx="${pw * 0.3}" ry="${ph * 0.7}" fill="url(#g)"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#8a9bb0"/><rect x="150" y="300" width="1300" height="650" rx="80" fill="#a02020"/><rect x="350" y="420" width="900" height="260" fill="#1b1b1b"/>${grille}<rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="6" fill="${bg}" stroke="#111" stroke-width="3"/>${body}${dirt}${shadow}${glare}</svg>`;
  const noise = await sharp({ create: { width: W, height: H, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 12 } } }).png().toBuffer();
  let img = sharp(Buffer.from(svg)).composite([{ input: noise, blend: 'overlay' }]);
  let buf = await img.png().toBuffer();
  if (c.angle || c.shear) buf = await sharp(buf).affine(c.shear ? [[1, c.shear], [0, 1]] : [[Math.cos(c.angle * Math.PI / 180), -Math.sin(c.angle * Math.PI / 180)], [Math.sin(c.angle * Math.PI / 180), Math.cos(c.angle * Math.PI / 180)]], { background: '#8a9bb0' }).png().toBuffer();
  let out = sharp(buf);
  if (c.dark) out = out.modulate({ brightness: c.dark });
  if (c.low) out = out.linear(0.35, 90);
  out = out.blur(0.4 + (c.blur ?? rnd() * 0.8));
  return out.jpeg({ quality: 45 + Math.floor(rnd() * 40) }).toBuffer();
};

const args = process.argv.slice(2);
const dirIdx = args.indexOf('--dir');
const count = Number(args.find((a) => /^\d+$/.test(a)) ?? 2);
const results = {};
const record = (cond, ok, ms, want, got) => { const r = (results[cond] ??= { n: 0, ok: 0, ms: 0, bad: [] }); r.n++; r.ok += ok ? 1 : 0; r.ms += ms; if (!ok) r.bad.push(`${want}→${got ?? 'none'}`); };

if (dirIdx >= 0) {
  const dir = args[dirIdx + 1];
  for (const f of fs.readdirSync(dir)) {
    const want = f.split(/[_.]/)[0].toUpperCase(); const t = Date.now();
    const r = await readPlate(fs.readFileSync(path.join(dir, f))); record('real', r.plate === want, Date.now() - t, want, r.plate);
  }
} else {
  for (const [name, c] of Object.entries(CONDITIONS)) for (let i = 0; i < count; i++) {
    const text = plateText(); const t = Date.now();
    const r = await readPlate(await scene(text, c)); record(name, r.plate === text, Date.now() - t, text, r.plate);
  }
}
let ok = 0, n = 0;
for (const [k, v] of Object.entries(results)) { ok += v.ok; n += v.n; console.log(k.padEnd(12), `${v.ok}/${v.n}`, `${Math.round(v.ms / v.n)}ms`, v.bad.join(' ')); }
console.log(`TOTAL ${ok}/${n} (${Math.round(100 * ok / n)}%)`);

