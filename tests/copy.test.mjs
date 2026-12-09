import assert from 'node:assert/strict';
import test from 'node:test';
import { errorText } from '../lib/copy.ts';

test('error text is lower-case and falls back for anything that is not an error', () => {
  assert.equal(errorText(new Error('Camera Access Is Off.'), 'fallback'), 'camera access is off.');
  assert.equal(errorText(new Error(''), 'could not save.'), 'could not save.');
  assert.equal(errorText('boom', 'could not save.'), 'could not save.');
  assert.equal(errorText(null, 'could not save.'), 'could not save.');
});
