import assert from 'node:assert/strict';
import test from 'node:test';
import { errorText } from '../lib/copy.ts';

test('error text is lower-case and falls back for anything that is not an error', () => {
  assert.equal(errorText(new Error('Camera Access Is Off.'), 'fallback'), 'camera access is off.');
  assert.equal(errorText(new Error(''), 'could not save.'), 'could not save.');
  assert.equal(errorText('boom', 'could not save.'), 'could not save.');
  assert.equal(errorText(null, 'could not save.'), 'could not save.');
});

test('messages our own database functions wrote are shown, and raw database errors are not', () => {
  assert.equal(errorText({ code: 'P0001', message: 'Try rewording it.' }, 'could not save.'), 'try rewording it.');
  assert.equal(errorText({ code: '23514', message: 'violates check constraint' }, 'could not save.'), 'could not save.');
});

test('a banned account hears why it cannot sign in', () => {
  assert.match(errorText(new Error('User is banned'), 'sign-in failed.'), /removed for breaking our rules/);
});
