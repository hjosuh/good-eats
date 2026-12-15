import assert from 'node:assert/strict';
import test from 'node:test';
import { isRetryable, retryDelayMs } from '../lib/retry.ts';

test('no connection is worth retrying', () => {
  assert.equal(isRetryable(new TypeError('Network request failed')), true);
  assert.equal(isRetryable({ name: 'StorageUnknownError', message: 'whatever' }), true);
  assert.equal(isRetryable({ name: 'offline', message: "can't reach good eats right now." }), true);
  // postgrest reports a fetch failure as an error whose message carries the TypeError.
  assert.equal(isRetryable({ message: 'TypeError: Network request failed', code: '' }), true);
  assert.equal(isRetryable({ message: 'The Internet connection appears to be offline.' }), true);
});

test('server hiccups are worth retrying', () => {
  assert.equal(isRetryable({ name: 'StorageApiError', message: 'Bad gateway', status: 502 }), true);
  assert.equal(isRetryable({ message: 'slow down', status: 429 }), true);
});

test('refusals are not', () => {
  assert.equal(isRetryable({ message: 'new row violates row-level security policy', code: '42501' }), false);
  assert.equal(isRetryable({ name: 'StorageApiError', message: 'mime type not supported', status: 415 }), false);
  assert.equal(isRetryable({ name: 'signed out', message: 'sign in again to keep going.' }), false);
  assert.equal(isRetryable(null), false);
  assert.equal(isRetryable('nope'), false);
});

test('retries back off to every five minutes', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(retryDelayMs), [15_000, 30_000, 60_000, 120_000, 300_000, 300_000]);
});
