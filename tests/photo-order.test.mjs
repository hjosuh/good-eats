import assert from 'node:assert/strict';
import test from 'node:test';
import { insertPicked, movePhoto, slotAt, slotOrigin } from '../lib/photoOrder.ts';

const grid = { columns: 3, tile: 100, gap: 10 };

test('moving a photo shifts the ones in between', () => {
  const photos = ['a', 'b', 'c', 'd'];
  assert.deepEqual(movePhoto(photos, 'd', 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(movePhoto(photos, 'a', 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(movePhoto(photos, 'a', 99), ['b', 'c', 'd', 'a']);
  assert.deepEqual(movePhoto(photos, 'c', -1), ['c', 'a', 'b', 'd']);
  assert.equal(movePhoto(photos, 'b', 1), photos);
  assert.equal(movePhoto(photos, 'gone', 0), photos);
  assert.deepEqual(photos, ['a', 'b', 'c', 'd']);
});

test('every slot is found again from where it sits', () => {
  for (let slot = 0; slot < 6; slot++) {
    const { x, y } = slotOrigin(slot, grid);
    assert.equal(slotAt(x, y, 6, grid), slot);
    assert.equal(slotAt(x + 40, y - 40, 6, grid), slot);
  }
});

test('a tile dragged past the photos stays among them', () => {
  assert.equal(slotAt(-300, -300, 5, grid), 0);
  assert.equal(slotAt(900, 900, 5, grid), 4);
  assert.equal(slotAt(220, 110, 5, grid), 4);
  assert.equal(slotAt(220, 500, 2, grid), 1);
});

test('photos line up as picked, whichever uploads first', () => {
  const batch = [];
  let photos = ['old'];
  for (const at of [2, 0, 3, 1]) {
    batch[at] = `p${at}`;
    photos = insertPicked(photos, batch, at);
  }
  assert.deepEqual(photos, ['old', 'p0', 'p1', 'p2', 'p3']);
  assert.equal(insertPicked(photos, batch, 1), photos);
});

test('a failed or removed upload leaves no hole', () => {
  const batch = [undefined, 'p1', undefined, 'p3'];
  assert.deepEqual(insertPicked(['p1', 'old'], batch, 3), ['p1', 'p3', 'old']);
  assert.deepEqual(insertPicked(['old'], batch, 3), ['old', 'p3']);
  assert.equal(insertPicked(['old'], batch, 0).length, 1);
});
