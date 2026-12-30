import assert from 'node:assert/strict';
import test from 'node:test';
import { RATE_EVERY_MS, timeToAskForRating } from '../lib/rateTiming.ts';

const now = Date.UTC(2026, 11, 30);

test('the first ask waits for the third plate', () => {
  assert.equal(timeToAskForRating(0, null, now), false);
  assert.equal(timeToAskForRating(2, null, now), false);
  assert.equal(timeToAskForRating(3, null, now), true);
  assert.equal(timeToAskForRating(40, null, now), true);
});

test('after that it asks at most every three months', () => {
  assert.equal(timeToAskForRating(4, now, now), false);
  assert.equal(timeToAskForRating(50, now - RATE_EVERY_MS + 1, now), false);
  assert.equal(timeToAskForRating(50, now - RATE_EVERY_MS, now), true);
});

test('a broken or future saved date does not block it for good', () => {
  assert.equal(timeToAskForRating(3, NaN, now), true);
  assert.equal(timeToAskForRating(3, now + RATE_EVERY_MS, now), true);
});
