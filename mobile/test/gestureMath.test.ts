import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project, rubberband } from '../src/lib/gestureMath.ts';

test('a quick flick projects far, a slow drag does not, and the direction is kept', () => {
  assert.ok(project(2000) > 700);        // a flick down would have gone a long way
  assert.ok(project(100) < 60);          // a slow drag stays near where it is
  assert.equal(project(0), 0);
  assert.equal(project(-1500), -project(1500));
});

test('past an edge the element follows less and less, and never past the dimension', () => {
  const small = rubberband(20, 300);
  const big = rubberband(200, 300);
  assert.ok(small > 0 && small < 20);              // already resisting
  assert.ok(big > small && big < 200 * 0.55 + 1);  // moves more, but less than the finger
  assert.ok(rubberband(100000, 300) < 300);        // a huge pull never leaves the screen
  assert.equal(rubberband(0, 300), 0);
});
