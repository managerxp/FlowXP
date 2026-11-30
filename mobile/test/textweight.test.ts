/* On some Android tablets, extra-bold text in the phone's own font is measured narrower than it is drawn and loses its last letter or word
   ("Sca" for "Scan", "Add" for "Add customer"). 600 is the heaviest weight allowed; headings use the Satoshi-Bold family instead. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

test('no screen uses a font weight above 600', () => {
  const bad = files('src').filter((f) => readFileSync(f, 'utf8').split('\n').some((l) => /fontWeight[^,}]*['"](700|800|900|bold)['"]/.test(l)));
  assert.deepEqual(bad, []);
});
