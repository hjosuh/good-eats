import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyVote, countLabel, createBatcher, EMPTY_TALLY, nextVote, toVote } from '../lib/votes.ts';

test('tapping a thumb votes, tapping it again takes it back, tapping the other switches', () => {
  assert.equal(nextVote(0, 1), 1);
  assert.equal(nextVote(1, 1), 0);
  assert.equal(nextVote(1, -1), -1);
  assert.equal(nextVote(-1, -1), 0);
});

test('the counts follow your vote before the server answers', () => {
  const start = { ups: 4, downs: 2, mine: 0 };
  assert.deepEqual(applyVote(start, 1), { ups: 5, downs: 2, mine: 1 });
  assert.deepEqual(applyVote({ ups: 5, downs: 2, mine: 1 }, -1), { ups: 4, downs: 3, mine: -1 });
  assert.deepEqual(applyVote({ ups: 4, downs: 3, mine: -1 }, 0), start);
  // Never below zero, even from a stale copy.
  assert.deepEqual(applyVote({ ...EMPTY_TALLY, mine: 1 }, 0), EMPTY_TALLY);
});

test('counts read short', () => {
  assert.equal(countLabel(0), '');
  assert.equal(countLabel(7), '7');
  assert.equal(countLabel(999), '999');
  assert.equal(countLabel(1250), '1.2k');
  assert.equal(countLabel(15400), '15k');
  assert.equal(toVote(-1), -1);
  assert.equal(toVote(null), 0);
  assert.equal(toVote(2), 0);
});

test('cards asking in the same tick share one request, in chunks', async () => {
  const calls = [];
  const queued = [];
  const load = createBatcher(
    async (keys) => {
      calls.push(keys);
      return new Map(keys.filter((k) => k !== 'gone').map((k) => [k, k.toUpperCase()]));
    },
    2,
    (run) => queued.push(run)
  );
  const results = Promise.all([load('a'), load('b'), load('a'), load('gone')]);
  assert.equal(queued.length, 1);
  queued[0]();
  assert.deepEqual(await results, ['A', 'B', 'A', undefined]);
  assert.deepEqual(calls, [['a', 'b'], ['gone']]);
});

test('a failed batch rejects every card waiting on it', async () => {
  const load = createBatcher(async () => {
    throw new Error('offline');
  });
  await assert.rejects(Promise.all([load('a'), load('b')]), /offline/);
});
