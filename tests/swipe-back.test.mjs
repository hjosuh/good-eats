import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swipesBack } from '../lib/swipeBack.ts';

test('a long drag or a quick flick goes back', () => {
  assert.equal(swipesBack(160, 0, 390), true);
  assert.equal(swipesBack(60, 900, 390), true);
});

test('a small drag, a drag pulled back, and a swipe the other way stay put', () => {
  assert.equal(swipesBack(60, 100, 390), false);
  assert.equal(swipesBack(20, 2000, 390), false);
  assert.equal(swipesBack(200, -500, 390), false);
  assert.equal(swipesBack(-200, -900, 390), false);
});
