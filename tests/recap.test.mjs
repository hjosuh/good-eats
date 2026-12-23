import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecap,
  buildYearRecap,
  periodLabel,
  postedPeriods,
  recapPeriod,
  shortPeriodLabel,
  spread,
  storySlides,
} from '../lib/recap.ts';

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

test('recapPeriod walks months and years', () => {
  assert.deepEqual(recapPeriod('month', '2026-12-15'), { kind: 'month', start: '2026-12-01', end: '2027-01-01' });
  assert.deepEqual(recapPeriod('year', '2026-12-15'), { kind: 'year', start: '2026-01-01', end: '2027-01-01' });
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

test('postedPeriods offers only months and years with plates, newest first', () => {
  const days = ['2026-12-20', '2026-12-01', '2026-10-31', '2025-12-31'];
  assert.deepEqual(
    postedPeriods(days, 'month').map((entry) => [entry.period.start, entry.plates]),
    [['2026-12-01', 2], ['2026-10-01', 1], ['2025-12-01', 1]]
  );
  assert.deepEqual(
    postedPeriods(days, 'year').map((entry) => [entry.period.start, entry.plates]),
    [['2026-01-01', 3], ['2025-01-01', 1]]
  );
  assert.deepEqual(postedPeriods([], 'month'), []);
});

test('shortPeriodLabel names the year only when it is not this one', () => {
  assert.equal(shortPeriodLabel(recapPeriod('month', '2026-10-31'), '2026-12-15'), 'october');
  assert.equal(shortPeriodLabel(recapPeriod('month', '2025-12-31'), '2026-12-15'), 'dec 2025');
  assert.equal(shortPeriodLabel(recapPeriod('year', '2025-12-31'), '2026-12-15'), '2025');
});

const year = recapPeriod('year', '2026-12-15');

test('buildYearRecap ranks spots, cuisines, orders, foodies and songs', () => {
  const joe = { spot: 'place:joe', spotName: "Joe's", cuisine: 'pizza' };
  const recap = buildYearRecap(
    [
      plate('a', '2026-03-02', { ...joe, dish: 'Spicy Rigatoni', with: ['maya'], song: { title: 'Espresso', artist: 'Sabrina' } }),
      plate('b', '2026-03-09', { ...joe, dish: 'spicy rigatoni ', with: ['maya', 'maya'], song: { title: 'Espresso', artist: 'Sabrina' } }),
      plate('c', '2026-05-01', { spot: 'place:k', spotName: 'Kimchi', cuisine: 'korean', with: ['ben'], song: { title: 'Taste', artist: 'Sabrina' } }),
      plate('d', '2026-12-01', { cuisine: 'other', dish: 'soup' }),
      plate('old', '2025-12-31', { ...joe, with: ['maya'] }),
    ],
    year,
    new Set(['place:joe']),
    '2026-12-15'
  );
  assert.deepEqual(recap.months, [{ name: 'march', count: 2 }, { name: 'may', count: 1 }, { name: 'december', count: 1 }]);
  assert.deepEqual(recap.topSpots, [{ name: "Joe's", count: 2 }, { name: 'Kimchi', count: 1 }]);
  assert.deepEqual(recap.topCuisines, [{ name: 'pizza', count: 2 }, { name: 'korean', count: 1 }]);
  assert.deepEqual(recap.topDish, { name: 'Spicy Rigatoni', count: 2 });
  assert.deepEqual(recap.topCompanions, [{ name: 'maya', count: 2 }, { name: 'ben', count: 1 }]);
  assert.deepEqual(recap.topSong, { title: 'Espresso', artist: 'Sabrina', count: 2 });
  assert.deepEqual(recap.topArtist, { name: 'Sabrina', count: 3 });
  assert.equal(recap.songs, 3);
  assert.equal(recap.newSpots, 1);
  assert.equal(recap.personality, null);
});

test('food personality follows the strongest habit', () => {
  const title = (extra, earlier = []) =>
    buildYearRecap(
      Array.from({ length: 6 }, (_, i) => plate(`p${i}`, `2026-06-0${i + 1}`, extra(i))),
      year,
      new Set(earlier),
      '2026-12-15'
    ).personality?.title;
  assert.equal(title(() => ({ late: true })), 'the night owl');
  assert.equal(title(() => ({ with: ['maya'] })), 'the plus one');
  assert.equal(title(() => ({ spot: 'place:joe' })), 'the regular');
  assert.equal(title((i) => ({ spot: `place:${i}` })), 'the explorer');
  assert.equal(title((i) => ({ spot: `place:${i}` }), ['place:0', 'place:1', 'place:2']), 'the omnivore');
  assert.equal(title(() => ({ meal: 'breakfast' })), 'the early bird');
});

test('storySlides leaves out slides with nothing to say', () => {
  const one = buildYearRecap([plate('a', '2026-06-01')], year, new Set(), '2026-12-15');
  assert.deepEqual(storySlides(one, { loved: false, wall: 1 }), ['cover', 'plates', 'card']);
  const full = buildYearRecap(
    Array.from({ length: 6 }, (_, i) =>
      plate(`p${i}`, `2026-0${i + 1}-02`, {
        spot: 'place:joe',
        spotName: "Joe's",
        cuisine: 'pizza',
        with: ['maya'],
        responses: i,
        song: { title: 'Espresso', artist: null },
      })
    ),
    year,
    new Set(),
    '2026-12-15'
  );
  assert.deepEqual(storySlides(full, { loved: true, wall: 6 }), [
    'cover', 'plates', 'months', 'meal', 'spots', 'taste', 'people', 'music', 'loved', 'photos', 'personality', 'card',
  ]);
  assert.ok(!storySlides(full, { loved: false, wall: 3 }).some((slide) => slide === 'loved' || slide === 'photos'));
});

test('spread keeps the first and last and never repeats', () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const picked = spread(items, 12);
  assert.equal(picked.length, 12);
  assert.equal(new Set(picked).size, 12);
  assert.equal(picked[0], 0);
  assert.equal(picked[11], 49);
  assert.deepEqual(spread([1, 2], 12), [1, 2]);
});
