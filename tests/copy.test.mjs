import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFLINE_TEXT, errorText, textingProblem } from '../lib/copy.ts';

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

test('a sign-in text that could not go out is explained in our words, and other sign-in errors keep theirs', () => {
  const hook = textingProblem({ message: 'Unexpected status code returned from hook: 500', code: 'unexpected_failure', status: 500 });
  assert.match(hook, /check it, or sign in with apple or google/);
  assert.match(textingProblem({ message: 'Error sending confirmation OTP to provider', status: 422 }), /try again in a bit/);
  assert.match(textingProblem({ message: 'Bad gateway', status: 502 }), /try again in a bit/);
  assert.equal(textingProblem({ message: 'For security purposes, you can only request this after 30 seconds.', status: 429 }), null);
});

test('no connection reads the same however the error arrives', () => {
  for (const err of [
    new TypeError('Network request failed'),
    { message: 'TypeError: Network request failed', code: '' },
    { message: 'TypeError: Failed to fetch', code: '' },
    { message: "offline: can't reach good eats right now. check your connection and try again.", code: '' },
  ]) {
    assert.equal(errorText(err, 'could not save.'), OFFLINE_TEXT);
  }
  assert.equal(
    errorText({ message: 'signed out: sign in again to keep going.', code: '' }, 'could not save.'),
    'sign in again to keep going.'
  );
});

test('the database\'s own wording never shows, even inside an Error', () => {
  assert.equal(
    errorText(new Error('new row violates row-level security policy'), 'could not save your reaction.'),
    'could not save your reaction.'
  );
  assert.equal(
    errorText({ code: '42501', message: 'new row violates row-level security policy' }, 'could not save.'),
    'could not save.'
  );
});
