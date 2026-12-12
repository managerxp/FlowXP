/* Our own number-plate reader: no AI service, no key, no cost per photo. Two small PaddleOCR models run here on the server (onnxruntime, CPU): one finds every line of text in the photo, one reads each line. The Indian plate format then picks the registration out of whatever else was read. The photo is held in memory for the one request and never stored. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { normalisePlate, fitsPlateFormat } from './plateScan.js';

const MODELS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../node_modules/@gutenye/ocr-models/assets');

/* The codes a registration can start with: every state and union territory (the Bharat series, 22BH1234AA, has its own shape). A read that starts with anything else is a misread, not a plate. */
const STATES = new Set('AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS UK UP UT WB'.split(' '));
const sensible = (p) => {
  if (/^\d{2}BH\d{4}[A-Z]{1,2}$/.test(p)) return true;
  const m = /^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{4})$/.exec(p);
  return Boolean(m && STATES.has(m[1]) && m[2] !== '00' && m[2] !== '0');
};
const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) n += 1; return n; };

/** The registration inside the text a reader gave, or null. Every 8 to 10 character run (and each run with one stray character dropped, such as a 0 read as "O0") is repaired by the plate format; the one that needed the least repair, and ignored the least of the text, wins. `texts` are the lines as read: two neighbours are also tried joined. Pure, so it is testable. */
export const findPlate = (texts) => {
  const lines = texts.map((s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean);
  const pool = [...lines];
  for (let i = 0; i + 1 < lines.length; i += 1) pool.push(lines[i] + lines[i + 1]);
  let best = null;
  const tryIt = (run, cost) => {
    // registration series never use the letters O or I (they look like 0 and 1): an "O" there is a Q whose tail was missed
    const p = normalisePlate(run)?.replace(/^([A-Z]{2}\d{2})([A-Z]{1,3})(?=\d{4}$)/, (_, head, series) => head + series.replace(/O/g, 'Q'));
    if (!p || !fitsPlateFormat(p) || !sensible(p)) return;
    const c = cost + changed(run, p);
    if (c > 2) return;
    if (!best || c < best.c || (c === best.c && p.length > best.p.length)) best = { p, c };
  };
  for (const s of pool) {
    for (let len = 10; len >= 8; len -= 1) for (let at = 0; at + len <= s.length; at += 1) tryIt(s.slice(at, at + len), (s.length - len) * 0.5);
    if (s.length >= 9 && s.length <= 12) for (let i = 0; i < s.length; i += 1) { const r = s.slice(0, i) + s.slice(i + 1); for (let len = Math.min(10, r.length); len >= 8; len -= 1) for (let at = 0; at + len <= r.length; at += 1) tryIt(r.slice(at, at + len), 1 + (r.length - len) * 0.5); }
  }
  return best ? best.p : null;
};

/** The plate among the lines read off a photo. Each line is { text, conf, x, y, w, h }. Pieces on one row are joined left to right ("AN" + "01"), and a row is tried with the row under it (a two-line plate). The most sure reading wins. Pure, so it is testable. */
export const plateFromLines = (lines) => {
  const rows = [];
  for (const l of [...lines].sort((a, b) => a.x - b.x)) {
    const row = rows.find((r) => Math.abs((r.y + r.h / 2) - (l.y + l.h / 2)) < Math.min(r.h, l.h) * 0.6 && l.x - (r.x + r.w) < Math.max(r.h, l.h) * 2);
    if (row) { const right = Math.max(row.x + row.w, l.x + l.w); row.text += l.text; row.conf = Math.min(row.conf, l.conf); row.y = Math.min(row.y, l.y); row.h = Math.max(row.h, l.h); row.w = right - row.x; }
    else rows.push({ ...l });
  }
  const tries = rows.map((r) => ({ text: r.text, conf: r.conf }));
  for (const a of rows) for (const b of rows) {
    const gap = b.y - (a.y + a.h), overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    if (b.y > a.y + a.h * 0.4 && gap < a.h && overlap > Math.min(a.w, b.w) * 0.4) tries.push({ text: a.text + b.text, conf: Math.min(a.conf, b.conf) });
  }
  let best = null;
  for (const t of tries) {
    const plate = findPlate([t.text]);
    // a plate that needed any repair is never "sure": the person is asked to check it
    const conf = plate && !t.text.includes(plate) ? Math.min(t.conf, 0.85) : t.conf;
    if (plate && (!best || conf > best.conf)) best = { plate, conf };
  }
  return best;
};

let models = null;
const load = async () => {
  if (models) return models;
  const ort = await import('onnxruntime-node');
  const model = (f) => ort.InferenceSession.create(path.join(MODELS, f), { executionProviders: ['cpu'], logSeverityLevel: 4 });
  const keys = ['', ...fs.readFileSync(path.join(MODELS, 'ppocr_keys_v1.txt'), 'utf8').split(/\r?\n/).filter((k) => k !== ''), ' '];   // 0 = the CTC blank
  models = { ort, keys, det: await model('ch_PP-OCRv4_det_infer.onnx'), rec: await model('ch_PP-OCRv4_rec_infer.onnx') };
  return models;
};

/* picture → the BGR, channels-first numbers both models were trained on */
const tensor = (ort, data, w, h, padW, mean, std) => {
  const plane = padW * h, t = new Float32Array(3 * plane);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) for (let c = 0; c < 3; c += 1) t[c * plane + y * padW + x] = (data[(y * w + x) * 3 + 2 - c] / 255 - mean[c]) / std[c];
  return new ort.Tensor('float32', t, [1, 3, h, padW]);
};

/* a picture held as plain pixels, so cutting pieces out of it never decodes the whole photo again */
const pixels = async (pipeline) => { const { data, info } = await pipeline.removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }); return { data, raw: { width: info.width, height: info.height, channels: 3 } }; };
const open = (p) => sharp(p.data, { raw: p.raw });

/** Where the lines of text are: the finder's probability picture, split into connected blobs, each with its tilt. */
const findLines = async (img, side) => {
  const { width: W, height: H } = img.raw;
  const { ort, det } = await load();
  const k = Math.min(1, side / Math.max(W, H));
  const w = Math.max(32, Math.round((W * k) / 32) * 32), h = Math.max(32, Math.round((H * k) / 32) * 32);
  const data = await open(img).resize(w, h, { fit: 'fill' }).raw().toBuffer();
  const out = await det.run({ [det.inputNames[0]]: tensor(ort, data, w, h, w, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]) });
  const prob = out[det.outputNames[0]].data, seen = new Uint8Array(w * h), boxes = [];
  for (let i = 0; i < w * h; i += 1) {
    if (seen[i] || prob[i] < 0.3) continue;
    const pts = [i]; seen[i] = 1;
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sum = 0;
    while (n < pts.length) {
      const c = pts[n], x = c % w, y = (c - x) / w;
      n += 1; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sum += prob[c];
      for (const d of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c - w, c + w]) if (d >= 0 && d < w * h && !seen[d] && prob[d] >= 0.3) { seen[d] = 1; pts.push(d); }
    }
    if (n < 30 || sum / n < 0.5) continue;
    const cx = sx / n, cy = sy / n;
    let angle = 0.5 * Math.atan2(2 * (sxy / n - cx * cy), (sxx / n - cx * cx) - (syy / n - cy * cy));
    if (Math.abs(angle) > 0.6) angle = 0;   // not a line of text lying roughly level
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let u0 = 0, u1 = 0, v0 = 0, v1 = 0;
    for (const c of pts) { const x = c % w, y = (c - x) / w, u = (x - cx) * cos + (y - cy) * sin, v = (y - cy) * cos - (x - cx) * sin; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const long = u1 - u0 + 1, thick = v1 - v0 + 1;
    if (thick < 5 || long < thick * 0.8) continue;
    const grow = (long * thick * 1.6) / (2 * (long + thick));   // the finder marks the core of the letters: grow it back to the whole line
    const sX = W / w, sY = H / h, mid = { u: (u0 + u1) / 2, v: (v0 + v1) / 2 };
    boxes.push({ cx: (cx + mid.u * cos - mid.v * sin) * sX, cy: (cy + mid.u * sin + mid.v * cos) * sY, w: (long + 2 * grow) * sX, h: (thick + 2 * grow) * sY, angle: angle * 180 / Math.PI });
  }
  return boxes.sort((a, b) => b.h * b.w - a.h * a.w).slice(0, 24);   // a plate is among the bigger writing
};

/** One found line, cut out, levelled and read. */
const readLine = async (img, box) => {
  const { ort, keys, rec } = await load();
  const { width: W, height: H } = img.raw;
  const rad = Math.abs(box.angle) * Math.PI / 180;
  const bw = box.w * Math.cos(rad) + box.h * Math.sin(rad), bh = box.w * Math.sin(rad) + box.h * Math.cos(rad);
  const x = Math.max(0, Math.round(box.cx - bw / 2)), y = Math.max(0, Math.round(box.cy - bh / 2));
  const cut = await open(img).extract({ left: x, top: y, width: Math.max(1, Math.min(W - x, Math.round(bw))), height: Math.max(1, Math.min(H - y, Math.round(bh))) }).png().toBuffer();
  let line = cut;
  if (Math.abs(box.angle) > 1.5) {
    const spun = await sharp(cut).rotate(-box.angle, { background: '#808080' }).png().toBuffer();
    const m = await sharp(spun).metadata();
    const cw = Math.min(m.width, Math.round(box.w)), ch = Math.min(m.height, Math.round(box.h));
    line = await sharp(spun).extract({ left: Math.floor((m.width - cw) / 2), top: Math.floor((m.height - ch) / 2), width: cw, height: ch }).png().toBuffer();
  }
  const { data, info } = await sharp(line).resize({ height: 48, width: 960, fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const full = info.height === 48 ? data : Buffer.concat([data, Buffer.alloc((48 - info.height) * info.width * 3, 127)]);
  const out = await rec.run({ [rec.inputNames[0]]: tensor(ort, full, info.width, 48, Math.max(64, Math.ceil(info.width / 32) * 32), [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]) });
  const o = out[rec.outputNames[0]], [, T, K] = o.dims;
  let text = '', last = 0, sum = 0, n = 0;
  for (let t = 0; t < T; t += 1) {
    let best = 0, p = -1;
    for (let c = 0; c < K; c += 1) { const v = o.data[t * K + c]; if (v > p) { p = v; best = c; } }
    if (best !== 0 && best !== last) { text += keys[best] ?? ''; sum += p; n += 1; }
    last = best;
  }
  return { text: text.toUpperCase().replace(/[^A-Z0-9]/g, ''), conf: n ? sum / n : 0, x: box.cx - box.w / 2, y: box.cy - box.h / 2, w: box.w, h: box.h };
};

/* The photo as it is; then with more local contrast, for night, shade and glare; then searched at full size, for a plate far away. */
const PASSES = [{ side: 960 }, { side: 960, boost: true }, { side: 1600, boost: true }];

let queue = Promise.resolve();
/** Read the plate in a photo. Returns { plate, confidence, problem }. One photo at a time, so a small server is never swamped. */
export const readPlate = (buffer) => {
  const job = queue.then(async () => {
    const upright = await pixels(sharp(buffer, { failOn: 'none' }).rotate().resize({ width: 1600, height: 1600, fit: 'inside' }));
    // a margin round the photo, so a tight crop of a plate still has room for the finder to see the letters' edges
    const framed = await pixels(open(upright).extend({ top: 40, bottom: 40, left: 40, right: 40, extendWith: 'mirror' }));
    for (const pass of PASSES) {
      const img = pass.boost ? await pixels(open(framed).clahe({ width: 128, height: 128, maxSlope: 3 })) : framed;
      const lines = [];
      let found = null, sinceFound = 0;
      for (const box of await findLines(img, pass.side)) {
        const l = await readLine(img, box);
        if (l.text) lines.push(l);
        found = plateFromLines(lines);
        // a sure plate, and a few more lines read after it (its other half): no need to read the rest of the photo
        if (found && found.conf >= 0.9 && (sinceFound += 1) > 4) break;
      }
      if (found) return { plate: found.plate, confidence: found.conf >= 0.9 ? 'high' : 'medium', problem: null };
    }
    return { plate: null, confidence: null, problem: 'no_plate' };
  });
  queue = job.catch(() => {});
  return job;
};
