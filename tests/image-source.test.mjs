import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signedSource } from '../lib/imageSource.ts';

test('signed photo URLs cache by their path, not their token', () => {
  const a = signedSource('https://x.supabase.co/storage/v1/object/sign/food-posts/u/1.jpg?token=aaa');
  const b = signedSource('https://x.supabase.co/storage/v1/object/sign/food-posts/u/1.jpg?token=bbb');
  assert.equal(a.cacheKey, b.cacheKey);
  assert.equal(a.uri.endsWith('token=aaa'), true);
  assert.equal(signedSource('file:///tmp/plate.jpg').cacheKey, 'file:///tmp/plate.jpg');
});

import { thumbPath } from '../lib/imageSource.ts';

test('a plate photo has its thumbnail beside it in the same folder', () => {
  assert.equal(thumbPath('u1/2026-12-21/p1-food.jpg'), 'u1/2026-12-21/p1-food-thumb.jpg');
  assert.equal(thumbPath('u1/2026-12-21/p1-selfie.JPG'), 'u1/2026-12-21/p1-selfie-thumb.jpg');
  assert.equal(thumbPath('u1/x/p1-food.png'), 'u1/x/p1-food.png-thumb.jpg');
});
