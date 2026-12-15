import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecap, periodLabel, recapPeriod, shiftPeriod } from '../lib/recap.ts';

const plate = (id, eaten_on, extra = {}) => ({
  id,
  eaten_on,
  spot: null,
  spotName: null,
  meal: 'dinner',
  late: false,
  responses: 0,
  with: [],
  ...extra,
});

test('recapPeriod and shiftPeriod walk months and years', () => {
  assert.deepEqual(recapPeriod('month', '2026-12-15'), { kind: 'month', start: '2026-12-01', end: '2027-01-01' });
  assert.deepEqual(recapPeriod('year', '2026-12-15'), { kind: 'year', start: '2026-01-01', end: '2027-01-01' });
  assert.deepEqual(shiftPeriod(recapPeriod('month', '2026-01-09'), -1), { kind: 'month', start: '2025-12-01', end: '2026-01-01' });
  assert.deepEqual(shiftPeriod(recapPeriod('month', '2026-12-09'), 1), { kind: 'month', start: '2027-01-01', end: '2027-02-01' });
  assert.deepEqual(shiftPeriod(recapPeriod('year', '2026-03-01'), -1), { kind: 'year', start: '2025-01-01', end: '2026-01-01' });
  assert.equal(periodLabel(recapPeriod('month', '2026-12-15')), 'december 2026');
  assert.equal(periodLabel(recapPeriod('year', '2026-12-15')), '2026');
});

test('buildRecap counts plates, days, spots and favorites in the period only', () => {
  const period = recapPeriod('month', '2026-12-15');
  const recap = buildRecap(
    [
      plate('a', '2026-12-01', { spot: 'place:joe', spotName: "Joe's", meal: 'lunch', with: ['maya'] }),
      plate('b', '2026-12-01', { spot: 'place:joe', spotName: "Joe's", meal: 'dinner', responses: 2 }),
      plate('c', '2026-12-08', { spot: 'place:new', spotName: 'Nuevo', meal: 'dinner', late: true, responses: 5, with: ['maya', 'ben'] }),
      plate('d', '2026-12-08', { meal: 'late night grubby', late: true }),
      plate('old', '2026-11-30', { spot: 'place:joe', responses: 99 }),
    ],
    period,
    new Set(['place:joe']),
    '2026-12-15'
  );
  assert.equal(recap.plates, 4);
  assert.equal(recap.days, 2);
  assert.equal(recap.daysSoFar, 15);
  assert.equal(recap.spots, 2);
  assert.equal(recap.newSpots, 1);
  assert.equal(recap.lateNights, 1);
  assert.deepEqual(recap.topSpot, { name: "Joe's", count: 2 });
  assert.deepEqual(recap.topMeal, { meal: 'dinner', count: 2 });
  assert.deepEqual(recap.topWeekday, { day: 'tuesdays', count: 4 });
  assert.deepEqual(recap.topCompanion, { name: 'maya', count: 2 });
  assert.deepEqual(recap.mostLoved, { id: 'c', responses: 5 });
});

test('buildRecap stays quiet when there is too little to say', () => {
  const period = recapPeriod('month', '2026-11-15');
  const recap = buildRecap([plate('a', '2026-11-02', { spot: 'pin:x', spotName: 'x' })], period, new Set(), '2026-12-15');
  assert.equal(recap.daysSoFar, 30);
  assert.equal(recap.topSpot, null);
  assert.equal(recap.topWeekday, null);
  assert.equal(recap.topCompanion, null);
  assert.equal(recap.mostLoved, null);
  assert.equal(recap.newSpots, 1);
  const empty = buildRecap([], recapPeriod('month', '2027-01-01'), new Set(), '2026-12-15');
  assert.equal(empty.plates, 0);
  assert.equal(empty.daysSoFar, 31);
});
