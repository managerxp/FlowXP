import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newFromSearch } from '../src/lib/newFromSearch.ts';

test('a search that did not find the item offers to add it', () => {
  assert.deepEqual(newFromSearch('  Amul   butter ', []), { name: 'Amul butter', barcode: '' });
  assert.deepEqual(newFromSearch('Amul butter', [{ name: 'Peanut butter' }]), { name: 'Amul butter', barcode: '' });
  assert.equal(newFromSearch('amul butter', [{ name: 'Amul Butter' }]), null);
  assert.deepEqual(newFromSearch('8901262010016', []), { name: '', barcode: '8901262010016' });
  assert.equal(newFromSearch('8901262010016', [{ name: 'Amul Butter' }]), null);
  assert.equal(newFromSearch('a', []), null);
});
