import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { foodArt, mealArt } from '../lib/foodArt.ts';
import { CUISINES } from '../lib/scores.ts';
import { spotKind } from '../lib/spotKind.ts';

test('every cuisine and meal has a drawing', () => {
  for (const cuisine of CUISINES.filter((c) => c !== 'other')) {
    const art = foodArt(cuisine);
    assert.ok(existsSync(new URL(`../assets/wrapped/${art}.webp`, import.meta.url)), cuisine);
    if (cuisine !== 'ramen') assert.notEqual(art, 'ramen', `${cuisine} should not fall back`);
  }
  for (const meal of ['breakfast', 'lunch', 'snack', 'dinner', 'late night grubby']) {
    assert.ok(existsSync(new URL(`../assets/wrapped/${mealArt(meal)}.webp`, import.meta.url)), meal);
  }
});

test('an order is drawn from its name when there is no cuisine', () => {
  assert.equal(foodArt(spotKind({ name: 'Birria Tacos' }).label), 'taco');
  assert.equal(foodArt(spotKind({ name: 'pho tai' }).label), 'pho');
  assert.equal(foodArt(spotKind({ name: 'the usual' }).label), 'ramen');
});
