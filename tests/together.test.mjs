import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  closesLabel,
  defaultPlanTime,
  isOpen,
  planCountLabel,
  planDay,
  pollWinner,
  splitPlans,
  tallyPoll,
} from '../lib/together.ts';

test('tallies votes per option and marks the leader', () => {
  const t = tallyPoll(['a', 'b', 'c'], [
    { option_id: 'a', user_id: '1' },
    { option_id: 'b', user_id: '2' },
    { option_id: 'a', user_id: '3' },
    { option_id: 'zzz', user_id: '4' },
  ]);
  assert.deepEqual(t.map((x) => x.votes), [2, 1, 0]);
  assert.deepEqual(t[0].voters, ['1', '3']);
  assert.equal(t[0].share, 2 / 3);
  assert.deepEqual(t.map((x) => x.leading), [true, false, false]);
  assert.equal(pollWinner(t), 'a');
});

test('no winner with no votes or a tie', () => {
  assert.equal(pollWinner(tallyPoll(['a', 'b'], [])), null);
  assert.ok(tallyPoll(['a', 'b'], []).every((x) => !x.leading && x.share === 0));
  const tie = tallyPoll(['a', 'b'], [
    { option_id: 'a', user_id: '1' },
    { option_id: 'b', user_id: '2' },
  ]);
  assert.equal(pollWinner(tie), null);
  assert.ok(tie.every((x) => x.leading));
});

test('closing labels', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  assert.equal(closesLabel('2026-12-22T12:10:00Z', now), 'closes in 10m');
  assert.equal(closesLabel('2026-12-22T15:00:00Z', now), 'closes in 3h');
  assert.equal(closesLabel('2026-12-25T12:00:00Z', now), 'closes in 3d');
  assert.equal(closesLabel('2026-12-22T11:00:00Z', now), 'closed');
  assert.equal(isOpen('2026-12-22T12:00:01Z', now), true);
  assert.equal(isOpen('2026-12-22T12:00:00Z', now), false);
});

test('plan answers read naturally', () => {
  assert.equal(planCountLabel(['going', 'going', 'maybe', 'out', 'invited']), '2 going · 1 maybe · 1 invited');
  assert.equal(planCountLabel(['out']), 'nobody’s in yet');
});

test('plan day is the local calendar day', () => {
  const d = new Date(2026, 11, 22, 23, 30);
  assert.equal(planDay(d.toISOString()), '2026-12-22');
});

test('splits upcoming and past plans', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  const plans = [
    { id: 'old', starts_at: '2026-12-01T19:00:00.000Z' },
    { id: 'later', starts_at: '2026-12-30T19:00:00.000Z' },
    { id: 'soon', starts_at: '2026-12-23T19:00:00.000Z' },
    { id: 'now', starts_at: '2026-12-22T08:00:00.000Z' },
  ];
  const { upcoming, past } = splitPlans(plans, now);
  assert.deepEqual(upcoming.map((p) => p.id), ['now', 'soon', 'later']);
  assert.deepEqual(past.map((p) => p.id), ['old']);
});

test('default plan time rounds to a quarter hour an hour out', () => {
  const d = defaultPlanTime(new Date(2026, 11, 22, 18, 7, 42));
  assert.equal(d.getHours(), 19);
  assert.equal(d.getMinutes(), 15);
  const e = defaultPlanTime(new Date(2026, 11, 22, 18, 50));
  assert.equal(e.getHours(), 20);
  assert.equal(e.getMinutes(), 0);
});
