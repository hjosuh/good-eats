import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRemoveSpot, collaboratorCount, peopleToPick } from '../lib/listSharing.ts';

test('the owner removes any spot, a collaborator only their own', () => {
  const list = { owner_id: 'ana' };
  assert.equal(canRemoveSpot(list, { added_by: 'ben' }, 'ana'), true);
  assert.equal(canRemoveSpot(list, { added_by: 'ben' }, 'ben'), true);
  assert.equal(canRemoveSpot(list, { added_by: 'ana' }, 'ben'), false);
  assert.equal(canRemoveSpot(list, { added_by: 'cyd' }, 'ben'), false);
  assert.equal(canRemoveSpot(list, { added_by: 'ana' }, undefined), false);
});

test('collaborators come first when picking, even when they are no longer a foodie', () => {
  const ids = (rows) => rows.map((r) => r.id);
  assert.deepEqual(ids(peopleToPick([{ id: 'x' }, { id: 'b' }], [{ id: 'a' }, { id: 'b' }])), ['x', 'b', 'a']);
  assert.equal(collaboratorCount(1), '1 of 2 added');
});
