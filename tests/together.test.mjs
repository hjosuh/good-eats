import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addPlusOne,
  atTime,
  closesLabel,
  defaultPlanTime,
  hourOf,
  isOpen,
  onDay,
  planCountLabel,
  planDay,
  planOver,
  planStarted,
  planWhen,
  pollWinner,
  splitPlans,
  tallyPoll,
  uses24Hours,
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
    { id: 'old', starts_at: '2026-12-01T19:00:00.000Z', ended_at: null },
    { id: 'later', starts_at: '2026-12-30T19:00:00.000Z', ended_at: null },
    { id: 'soon', starts_at: '2026-12-23T19:00:00.000Z', ended_at: null },
    { id: 'now', starts_at: '2026-12-22T08:00:00.000Z', ended_at: null },
    { id: 'ended', starts_at: '2026-12-22T10:00:00.000Z', ended_at: '2026-12-22T11:30:00.000Z' },
  ];
  const { upcoming, past } = splitPlans(plans, now);
  assert.deepEqual(upcoming.map((p) => p.id), ['now', 'soon', 'later']);
  assert.deepEqual(past.map((p) => p.id), ['ended', 'old']);
});

test('a plan can end once it starts, and is over when ended or six hours in', () => {
  const plan = { starts_at: '2026-12-22T18:30:00.000Z', ended_at: null };
  const at = (time) => Date.parse(`2026-12-${time}:00Z`);
  assert.equal(planStarted(plan, at('22T18:29')), false);
  assert.equal(planStarted(plan, at('22T18:30')), true);
  assert.equal(planOver(plan, at('22T20:21')), false);
  assert.equal(planOver(plan, at('23T00:31')), true);
  assert.equal(planOver({ ...plan, ended_at: '2026-12-22T20:21:00.000Z' }, at('22T20:21')), true);
});

test('plus ones are tidied, never repeated and capped', () => {
  assert.deepEqual(addPlusOne(['Sam'], '  Big   Mike '), ['Sam', 'Big Mike']);
  const names = ['Sam'];
  assert.equal(addPlusOne(names, 'sam '), names);
  assert.equal(addPlusOne(names, '   '), names);
  const full = Array.from({ length: 10 }, (_, i) => `n${i}`);
  assert.equal(addPlusOne(full, 'one more'), full);
  assert.equal(addPlusOne([], 'x'.repeat(60))[0].length, 40);
});

test('default plan time rounds to a quarter hour an hour out', () => {
  const d = defaultPlanTime(new Date(2026, 11, 22, 18, 7, 42));
  assert.equal(d.getHours(), 19);
  assert.equal(d.getMinutes(), 15);
  const e = defaultPlanTime(new Date(2026, 11, 22, 18, 50));
  assert.equal(e.getHours(), 20);
  assert.equal(e.getMinutes(), 0);
});

test('picking a day keeps the time, and picking a time keeps the day', () => {
  const at = new Date(2026, 11, 31, 19, 30);
  assert.equal(onDay(at, '2027-01-15').getTime(), new Date(2027, 0, 15, 19, 30).getTime());
  assert.equal(atTime(at, 0, 5).getTime(), new Date(2026, 11, 31, 0, 5).getTime());
});

test('the 12-hour wheel starts at 12', () => {
  assert.equal(hourOf(0, false), 0);
  assert.equal(hourOf(0, true), 12);
  assert.equal(hourOf(7, true), 19);
  assert.equal(hourOf(11, false), 11);
});

test('says when a plan is in words', () => {
  const now = new Date(2026, 11, 31, 9, 0);
  const said = (d) => planWhen(d, now, 'en-US').replace(/\s/g, ' ');
  assert.equal(said(new Date(2026, 11, 31, 19, 0)), 'today · 7:00 pm');
  assert.equal(said(new Date(2027, 0, 1, 12, 5)), 'tomorrow · 12:05 pm');
  assert.equal(said(new Date(2027, 0, 15, 19, 0)), 'fri, jan 15 · 7:00 pm');
});

test('knows a 24-hour clock in any numerals', () => {
  assert.equal(uses24Hours('en-US'), false);
  assert.equal(uses24Hours('en-GB'), true);
  assert.equal(uses24Hours('fa-IR'), true);
  assert.equal(uses24Hours('ar-EG'), false);
});
