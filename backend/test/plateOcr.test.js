import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { findPlate, plateFromLines, readPlate } from '../src/modules/ai/plateOcr.js';

test('findPlate picks the registration out of what the reader saw, repairing look-alikes', () => {
  assert.equal(findPlate(['IND', 'KA01AB1234', 'IND']), 'KA01AB1234');
  assert.equal(findPlate(['KAO01AB1234']), 'KA01AB1234');      // a 0 read as "O0"
  assert.equal(findPlate(['AN01O7848']), 'AN01Q7848');         // no series uses the letter O
  assert.equal(findPlate(['MH12', 'DE1433']), 'MH12DE1433');
  assert.equal(findPlate(['22BH1234AA']), '22BH1234AA');
});

test('findPlate refuses text that is not a plate', () => {
  assert.equal(findPlate(['HELLO WORLD 12345']), null);
  assert.equal(findPlate(['AO1AB1234']), null);   // AO is not a state
  assert.equal(findPlate(['MH120143']), null);    // no series letters
  assert.equal(findPlate([]), null);
});

const line = (text, x, y, w, h, conf = 0.98) => ({ text, x, y, w, h, conf });

test('plateFromLines joins pieces of a row and the two rows of a scooter plate', () => {
  assert.equal(plateFromLines([line('AN', 100, 100, 80, 60), line('01', 230, 102, 80, 60), line('T5107', 110, 165, 210, 70), line('VELAVANMOTORS', 90, 260, 250, 20)]).plate, 'AN01T5107');
  const repaired = plateFromLines([line('AN01', 100, 100, 200, 60), line('07848', 100, 165, 210, 60)]);
  assert.equal(repaired.plate, 'AN01Q7848');
  assert.ok(repaired.conf < 0.9, 'a repaired plate is never "sure"');
  assert.equal(plateFromLines([line('AN01', 100, 100, 200, 60), line('D2463', 900, 700, 210, 60)]), null, 'rows far apart are not one plate');
});

test('readPlate reads a plate in a whole photo, and says no_plate for a blank one', { timeout: 120000 }, async () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#8a9bb0"/><rect x="150" y="300" width="1300" height="650" rx="80" fill="#a02020"/><rect x="620" y="744" width="360" height="97" rx="6" fill="#fff" stroke="#111" stroke-width="3"/><text x="800" y="810" font-family="Arial" font-weight="bold" font-size="48" text-anchor="middle" fill="#111">DL3CAB1234</text></svg>`;
  assert.equal((await readPlate(await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer())).plate, 'DL3CAB1234');
  const blank = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#888' } }).jpeg().toBuffer();
  assert.deepEqual(await readPlate(blank), { plate: null, confidence: null, problem: 'no_plate' });
});
