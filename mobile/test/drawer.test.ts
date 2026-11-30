import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRAWER_PULSE, escposBytes } from '../src/lib/escpos.ts';

test('the drawer button sends the same pulse a receipt does', () => {
  assert.deepEqual(DRAWER_PULSE, [0x1b, 0x70, 0x00, 0x19, 0xfa]);
  const bytes = Array.from(escposBytes('x', '58mm' as never, { drawer: true }));
  assert.deepEqual(bytes.slice(2, 7), DRAWER_PULSE);
});
