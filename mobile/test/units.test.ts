import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitChips } from '../src/lib/units.ts';

test('unit buttons: three first, the picked one stays visible, More shows all', () => {
  assert.deepEqual(unitChips('pc', false).map((c) => c.id), ['pc', 'kg', 'litre', 'more']);
  assert.deepEqual(unitChips('box', false).map((c) => c.id), ['pc', 'kg', 'litre', 'box', 'more']);
  assert.ok(unitChips('pc', true).length > 8);
  assert.ok(!unitChips('pc', true).some((c) => c.id === 'more'));
});
