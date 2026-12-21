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
