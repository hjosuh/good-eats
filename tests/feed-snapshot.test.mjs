import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEED_SNAPSHOT_POSTS, makeSnapshot, readSnapshot, snapshotKey } from '../lib/feedSnapshot.ts';

const base = { userId: 'u1', date: '2026-12-22', mine: [{ id: 'm' }], posts: [], friendCount: 3, circlePosted: 1 };

test('round trips for the same person and day', () => {
  const now = 1_000_000;
  const raw = JSON.stringify(makeSnapshot(base, now));
  const snap = readSnapshot(raw, 'u1', '2026-12-22', now + 1000);
  assert.equal(snap.friendCount, 3);
  assert.deepEqual(snap.mine, [{ id: 'm' }]);
});

test('ignores other people, other days, old, future and broken snapshots', () => {
  const now = 10 * 3600_000;
  const raw = JSON.stringify(makeSnapshot(base, now));
  assert.equal(readSnapshot(raw, 'u2', '2026-12-22', now), null);
  assert.equal(readSnapshot(raw, 'u1', '2026-12-23', now), null);
  assert.equal(readSnapshot(raw, 'u1', '2026-12-22', now + 13 * 3600_000), null);
  assert.equal(readSnapshot(raw, 'u1', '2026-12-22', now - 3600_000), null);
  assert.equal(readSnapshot('{nope', 'u1', '2026-12-22', now), null);
  assert.equal(readSnapshot(null, 'u1', '2026-12-22', now), null);
  assert.equal(readSnapshot(JSON.stringify({ ...JSON.parse(raw), v: 99 }), 'u1', '2026-12-22', now), null);
});

test('keeps only the first posts', () => {
  const posts = Array.from({ length: 30 }, (_, i) => ({ id: i }));
  assert.equal(makeSnapshot({ ...base, posts }).posts.length, FEED_SNAPSHOT_POSTS);
  assert.equal(snapshotKey('abc'), 'feed-snapshot:abc');
});
