import test from 'node:test';
import assert from 'node:assert/strict';
import {
  freshPicker,
  buildPlansRecap,
  buildRecap,
  buildYearRecap,
  periodLabel,
  monthWeeks,
  postedPeriods,
  recapPeriod,
  shortPeriodLabel,
  spread,
  storySlides,
  traitLean,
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

test('buildYearRecap ranks spots, cuisines, orders and foodies', () => {
  const joe = { spot: 'place:joe', spotName: "Joe's", cuisine: 'pizza' };
  const recap = buildYearRecap(
    [
      plate('a', '2026-03-02', { ...joe, dish: 'Spicy Rigatoni', with: ['maya'] }),
      plate('b', '2026-03-09', { ...joe, dish: 'spicy rigatoni ', with: ['maya', 'maya'] }),
      plate('c', '2026-05-01', { spot: 'place:k', spotName: 'Kimchi', cuisine: 'korean', with: ['ben'] }),
      plate('d', '2026-12-01', { cuisine: 'other', dish: 'soup' }),
      plate('old', '2025-12-31', { ...joe, with: ['maya'] }),
    ],
    year,
    new Set(['place:joe']),
    '2026-12-15'
  );
  assert.deepEqual(recap.months, [{ name: 'march', count: 2 }, { name: 'may', count: 1 }, { name: 'december', count: 1 }]);
  assert.deepEqual(recap.topSpots, [{ name: "Joe's", count: 2, key: 'place:joe' }, { name: 'Kimchi', count: 1, key: 'place:k' }]);
  assert.deepEqual(recap.topCuisines, [{ name: 'pizza', count: 2 }, { name: 'korean', count: 1 }]);
  assert.deepEqual(recap.topDish, { name: 'Spicy Rigatoni', count: 2 });
  assert.deepEqual(recap.topCompanions, [{ name: 'maya', count: 2 }, { name: 'ben', count: 1 }]);
  assert.equal(recap.newSpots, 1);
  assert.equal(recap.personality, null);
});

test('monthWeeks lays a month out Sunday first', () => {
  const december = monthWeeks(recapPeriod('month', '2026-12-15'));
  assert.deepEqual(december[0], [null, null, 1, 2, 3, 4, 5]);
  assert.deepEqual(december[4], [27, 28, 29, 30, 31, null, null]);
  assert.equal(monthWeeks(recapPeriod('month', '2026-02-01')).length, 4);
  assert.equal(monthWeeks(recapPeriod('month', '2026-08-01')).length, 6);
  assert.equal(monthWeeks(recapPeriod('month', '2028-02-01')).flat().filter(Boolean).length, 29);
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
  assert.deepEqual(storySlides(one, { loved: false, stack: 1, plans: 0, stops: 0 }), ['cover', 'plates', 'card']);
  const full = buildYearRecap(
    Array.from({ length: 6 }, (_, i) =>
      plate(`p${i}`, `2026-0${i + 1}-02`, {
        spot: 'place:joe',
        spotName: "Joe's",
        cuisine: 'pizza',
        with: ['maya'],
        responses: i,
      })
    ),
    year,
    new Set(),
    '2026-12-15'
  );
  assert.deepEqual(storySlides(full, { loved: true, stack: 6, plans: 2, stops: 1 }), [
    'cover', 'plates', 'months', 'meal', 'spots', 'world', 'taste', 'people', 'plans', 'loved', 'photos', 'personality', 'traits', 'profile', 'card',
  ]);
  assert.ok(!storySlides(full, { loved: false, stack: 2, plans: 0, stops: 0 }).some((slide) => slide === 'loved' || slide === 'photos'));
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

test('traits place someone between each pair of habits', () => {
  const traits = (extra, day = (i) => `2026-06-0${i + 1}`) =>
    Object.fromEntries(
      buildYearRecap(Array.from({ length: 7 }, (_, i) => plate(`p${i}`, day(i), extra(i))), year, new Set(), '2026-12-15').traits.map(
        (trait) => [trait.right, trait]
      )
    );
  const loyal = traits(() => ({ spot: 'place:joe', with: ['maya'], meal: 'breakfast' }));
  assert.equal(loyal.adventurous.value, 0);
  assert.equal(loyal.social.value, 1);
  assert.equal(loyal.late.value, 0);
  // One plate a day for a week is an even split.
  assert.ok(Math.abs(loyal.weekend.value - 0.5) < 1e-9);
  assert.deepEqual(traitLean(loyal.adventurous), { side: 'loyal', percent: 100 });
  const roamer = traits((i) => ({ spot: `place:${i}`, late: true }), () => '2026-06-06');
  assert.equal(roamer.adventurous.value, 1);
  assert.equal(roamer.late.value, 1);
  assert.equal(roamer.weekend.value, 1);
  assert.equal(traits(() => ({})).adventurous, undefined);
  assert.deepEqual(traitLean({ left: 'solo', right: 'social', value: 0.72 }), { side: 'social', percent: 72 });
});

test('every food personality is complete and matched with another real one', () => {
  const found = new Map();
  const cases = [
    () => ({ late: true }),
    () => ({ with: ['maya'] }),
    () => ({ spot: 'place:joe' }),
    (i) => ({ spot: `place:${i}` }),
    () => ({ meal: 'breakfast' }),
    () => ({}),
  ];
  const add = (plates) => {
    const { personality } = buildYearRecap(plates, year, new Set(), '2026-12-15');
    found.set(personality.title, personality);
  };
  for (const extra of cases) add(Array.from({ length: 6 }, (_, i) => plate(`p${i}`, `2026-06-0${i + 1}`, extra(i))));
  add(Array.from({ length: 6 }, (_, i) => plate(`w${i}`, '2026-06-06')));
  assert.equal(found.size, 7);
  for (const [title, one] of found) {
    assert.equal(new Set(one.words).size, 3);
    assert.ok(one.line && one.strength && one.weakness);
    assert.ok(found.has(one.match) && one.match !== title, title);
    const { about, traits, greenFlag, redFlag } = one.profile;
    assert.ok(about && greenFlag && redFlag);
    assert.equal(new Set(traits.map(([name]) => name)).size, 4);
    for (const text of [about, ...traits.map(([, note]) => note)]) assert.doesNotMatch(text, /undefined|null|NaN|\b[01] (plates|times|cuisines|spots)/);
  }
});

test('how someone is wired is told with their own habits, and only the ones they have', () => {
  const wired = (extra) =>
    buildYearRecap(Array.from({ length: 6 }, (_, i) => plate(`p${i}`, `2026-06-0${i + 1}`, extra(i))), year, new Set(), '2026-12-15').personality.profile;
  const note = (profile, name) => profile.traits.find(([trait]) => trait === name)[1];

  const roamer = wired((i) => ({ spot: `place:${i}`, spotName: `Spot ${i}`, cuisine: ['thai', 'pizza', 'korean', 'other'][i % 4] }));
  assert.match(roamer.about, /^6 of your 6 spots were new/);
  assert.match(note(roamer, 'curious'), /^3 cuisines/);
  assert.match(note(roamer, 'optimistic'), /more than once/);
  // No cuisines known, so none are claimed.
  assert.doesNotMatch(note(wired((i) => ({ spot: `place:${i}` })), 'curious'), /cuisines/);

  const loyal = wired(() => ({ spot: 'place:joe', spotName: "Joe's", dish: 'Spicy Rigatoni' }));
  assert.match(loyal.about, /^6 plates at joe's/);
  assert.match(note(loyal, 'devoted'), /^you had spicy rigatoni 6 times/);
  // A spot with no name, or one too long for a sentence, isn't named.
  for (const spotName of [null, 'The Very Long Name Of A Restaurant Downtown']) {
    assert.match(wired(() => ({ spot: 'place:joe', spotName })).about, /^one spot got 6 of your 6 plates/);
  }

  const friendly = wired((i) => ({ with: i ? ['Maya'] : ['ben', 'Maya'] }));
  assert.match(note(friendly, 'warm'), /2 different foodies/);
  assert.match(note(friendly, 'loyal'), /^6 plates with maya/);
});

test('the meal guess always offers the right answer among four, in the order of the day', () => {
  const choices = (meals) => buildYearRecap(meals.map((meal, i) => plate(`p${i}`, '2026-06-01', { meal })), year, new Set(), '2026-12-15').mealChoices;
  assert.deepEqual(choices(['late night grubby', 'late night grubby', 'lunch', 'snack', 'breakfast']), ['breakfast', 'lunch', 'snack', 'late night grubby']);
  assert.equal(choices(['dinner']).length, 4);
  assert.ok(choices(['dinner']).includes('dinner'));
});

test('photos are only repeated when there is nothing else to show', () => {
  const pick = freshPicker([1, 2, 3, 4]);
  const even = (n) => n % 2 === 0;
  assert.equal(pick(even), 4);
  assert.equal(pick(() => true), 3);
  assert.equal(pick(even), 2);
  assert.equal(pick(even), 4);
  assert.equal(pick((n) => n > 9), undefined);
});

test('plans recap counts yours, plus ones and who came most', () => {
  const maya = { id: 'm', name: 'maya', avatar: null };
  const otherMaya = { id: 'm2', name: 'maya', avatar: null };
  const ben = { id: 'b', name: 'ben', avatar: 'b.jpg' };
  assert.deepEqual(
    buildPlansRecap([
      { mine: true, with: [maya, ben], plusOnes: 2 },
      { mine: false, with: [ben, otherMaya], plusOnes: 1 },
    ]),
    {
      count: 2,
      mine: 1,
      plusOnes: 3,
      crew: [{ ...ben, count: 2 }, { ...maya, count: 1 }, { ...otherMaya, count: 1 }],
    }
  );
  assert.deepEqual(buildPlansRecap([]), { count: 0, mine: 0, plusOnes: 0, crew: [] });
});
