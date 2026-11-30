import test from 'node:test';
import assert from 'node:assert/strict';
import { isHandheld } from '../src/lib/device.js';

test('only a computer is offered the browser install', () => {
  const on = (userAgent, maxTouchPoints = 0) => isHandheld({ userAgent, maxTouchPoints });
  assert.equal(on('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36'), false);
  assert.equal(on('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36', 10), false);   // a touch laptop
  assert.equal(on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'), false);
  assert.equal(on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5), true);   // iPad
  assert.equal(on('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', 5), true);
  assert.equal(on('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile Safari/537.36', 5), true);
  assert.equal(on('Mozilla/5.0 (Linux; Android 15; SM-X210) Chrome/140 Safari/537.36', 5), true);   // Android tablet
});
