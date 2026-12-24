import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isRetryable } from '../lib/retry.ts';
import { missedTagsText, tagEach } from '../lib/tagEach.ts';

const refusing = (blocked, calls = []) => async (ids) => {
  calls.push(ids);
  return { error: ids.some((id) => blocked.includes(id)) ? { message: 'refused' } : null };
};

test('everyone is tagged in one request when nobody is refused', async () => {
  const calls = [];
  assert.deepEqual(await tagEach(['a', 'b'], refusing([], calls), isRetryable), []);
  assert.deepEqual(calls, [['a', 'b']]);
  assert.deepEqual(await tagEach([], refusing([], calls), isRetryable), []);
  assert.equal(calls.length, 1);
});

test('one refused foodie does not cost the others their tag', async () => {
  const calls = [];
  assert.deepEqual(await tagEach(['a', 'b', 'c'], refusing(['b'], calls), isRetryable), ['b']);
  assert.deepEqual(calls, [['a', 'b', 'c'], ['a'], ['b'], ['c']]);
});

test('the message says who was left out', () => {
  assert.match(missedTagsText(2, 2), /the foodies you tagged/);
  assert.match(missedTagsText(1, 3), /one foodie you tagged/);
  assert.match(missedTagsText(2, 3), /2 foodies you tagged/);
});

test('a lost connection is tried once more for everyone, not person by person', async () => {
  let calls = 0;
  const offline = async () => ({ error: ++calls && { message: 'TypeError: Network request failed' } });
  assert.deepEqual(await tagEach(['a', 'b'], offline, isRetryable), ['a', 'b']);
  assert.equal(calls, 2);
  let tries = 0;
  const blip = async () => ({ error: tries++ ? null : { message: 'Network request failed' } });
  assert.deepEqual(await tagEach(['a', 'b'], blip, isRetryable), []);
});
