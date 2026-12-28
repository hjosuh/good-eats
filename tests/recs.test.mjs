import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appleSpots,
  boxWidth,
  byCenter,
  overpassQuery,
  overpassSpots,
  parsePlaces,
  placeAt,
  SPOTS_MAX_WIDTH,
  untracked,
} from '../lib/places.ts';
import {
  addDish,
  boxAround,
  clampScore,
  formatScore,
  matchLabel,
  mutualLabel,
  reviewsLabel,
  offsetOf,
  placeTags,
  pushRoute,
  scoreAt,
  scoreTier,
  stepScore,
} from '../lib/scores.ts';

test('scores round to one decimal between 1.0 and 5.0', () => {
  assert.equal(clampScore(3.14), 3.1);
  assert.equal(clampScore(2.55), 2.6);
  assert.equal(clampScore(0), 1);
  assert.equal(clampScore(7), 5);
  assert.equal(clampScore(Number.NaN), 1);
  assert.equal(stepScore(4.9, 3), 5);
  assert.equal(stepScore(3, -1), 2.9);
  assert.equal(formatScore(4), '4.0');
  assert.equal(formatScore('3.10'), '3.1');
  assert.equal(formatScore(null), '–');
  assert.deepEqual([4.5, 4, 3.9, 2, 1.9].map(scoreTier), ['must go', 'great', 'good', 'meh', 'skip']);
});

test('the rating slider maps positions to scores and back', () => {
  assert.equal(scoreAt(0, 200), 1);
  assert.equal(scoreAt(200, 200), 5);
  assert.equal(scoreAt(-40, 200), 1);
  assert.equal(scoreAt(100, 200), 3);
  assert.equal(scoreAt(10, 0), 4);
  for (const score of [1, 2.5, 3.1, 4.7, 5]) assert.equal(scoreAt(offsetOf(score, 320), 320), score);
});

test('dishes are trimmed, lower case, unique and capped at five', () => {
  let dishes = addDish([], '  Spicy   Vodka Rigatoni ');
  assert.deepEqual(dishes, ['spicy vodka rigatoni']);
  assert.equal(addDish(dishes, 'SPICY VODKA RIGATONI'), dishes);
  assert.equal(addDish(dishes, '   '), dishes);
  for (const d of ['a', 'b', 'c', 'd', 'e']) dishes = addDish(dishes, d);
  assert.equal(dishes.length, 5);
  assert.equal(addDish(dishes, 'x'.repeat(60)).length, 5);
  assert.equal(addDish([], 'x'.repeat(60))[0].length, 40);
});

test('place tags and taste labels read naturally', () => {
  assert.equal(placeTags('japanese', 2), 'japanese · $$');
  assert.equal(placeTags('not a cuisine', 9), '');
  assert.equal(placeTags(null, 4), '$$$$');
  assert.deepEqual([95, 85, 70, 55, 10].map(matchLabel), [
    'taste twin',
    'great taste match',
    'similar taste',
    'some overlap',
    'different tastes',
  ]);
});

test('suggested people say who you have in common', () => {
  assert.equal(mutualLabel(0, []), '');
  assert.equal(mutualLabel(1, ['Maya']), 'foodies with maya');
  assert.equal(mutualLabel(2, ['Maya', 'Sam']), 'foodies with maya and sam');
  assert.equal(mutualLabel(5, ['Maya', 'Sam']), 'foodies with maya and 4 more');
  assert.equal(mutualLabel(2, ['Maya']), 'foodies with maya and 1 more');
  assert.equal(mutualLabel(1, ['Maya', 'Sam']), 'foodies with maya');
  assert.equal(mutualLabel(3, [null, '  ']), '3 mutual foodies');
  assert.equal(mutualLabel(Number.NaN, ['Maya']), '');
});

test('suggested reviewers say how much they have reviewed', () => {
  assert.equal(reviewsLabel(1), '1 review');
  assert.equal(reviewsLabel(4), '4 reviews');
});

test('map boxes wrap across the antimeridian and cover the world when zoomed out', () => {
  const lowell = boxAround({ lat: 42.6, lng: -71.3 }, 0.2);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
  near(lowell.south, 42.5);
  near(lowell.north, 42.7);
  near(lowell.west, -71.4);
  near(lowell.east, -71.2);
  const pacific = boxAround({ lat: 0, lng: 179 }, 4);
  assert.equal(pacific.west, 177);
  assert.equal(pacific.east, -179);
  assert.ok(pacific.west > pacific.east);
  assert.deepEqual(boxAround({ lat: 80, lng: 0 }, 40, 400), { south: 60, west: -180, north: 90, east: 180 });
});

test('notification links only open known screens and real ids', () => {
  const id = '0F8FAD5B-D9CB-469F-A165-70867728950E';
  assert.equal(pushRoute(`/place/${id}`), `/place/${id.toLowerCase()}`);
  assert.equal(pushRoute(`/list/${id}`), `/list/${id.toLowerCase()}`);
  assert.equal(pushRoute(`/poll/${id}`), `/poll/${id.toLowerCase()}`);
  assert.equal(pushRoute(`/plan/${id}`), `/plan/${id.toLowerCase()}`);
  assert.equal(pushRoute('/profile'), '/(tabs)/profile');
  assert.equal(pushRoute(`/post/${id}`), `/post/${id.toLowerCase()}`);
  assert.equal(pushRoute(`/foodie/${id}`), `/foodie/${id.toLowerCase()}`);
  assert.equal(pushRoute('/recs'), '/(tabs)/recs');
  assert.equal(pushRoute('/activity'), '/activity');
  assert.equal(pushRoute('/foodie/maya'), null);
  assert.equal(pushRoute('/', id), `/post/${id.toLowerCase()}`);
  assert.equal(pushRoute('/'), '/(tabs)');
  assert.equal(pushRoute('/', 'not-an-id'), '/(tabs)');
  assert.equal(pushRoute('/place/not-an-id'), null);
  assert.equal(pushRoute('/post/not-an-id'), null);
  assert.equal(pushRoute(`/post/${id}/edit`), null);
  assert.equal(pushRoute('/settings/../../x'), null);
  assert.equal(pushRoute(42), null);
});

test('named venues from search and dropped pins keep their map id so they can be rated', () => {
  const feature = (properties, coordinates) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties,
  });
  const body = {
    features: [
      feature(
        { name: 'China Star', osm_type: 'N', osm_id: 123456, street: 'Bridge Street', city: 'Lowell' },
        [-71.31, 42.64]
      ),
      feature({ name: 'Bridge Street', osm_type: 'W', osm_id: 99, type: 'street', city: 'Lowell' }, [-71.31, 42.641]),
      feature({ name: 'Mystery Spot', osm_type: 'X', osm_id: 'bad id' }, [-71.2, 42.6]),
    ],
  };
  const hits = parsePlaces(body);
  assert.equal(hits.find((h) => h.name === 'China Star')?.ref, 'N123456');
  assert.equal(hits.find((h) => h.name === 'Mystery Spot')?.ref, undefined);
  assert.equal(placeAt(body, { lat: 42.64, lng: -71.31 }).ref, 'N123456');
  assert.equal(placeAt(body, { lat: 10, lng: 10 }).ref, undefined);
});

test('area search keeps only rateable places to eat, from either map', () => {
  const apple = appleSpots([
    {
      id: 'I64EB217C811B5150',
      name: 'Lanxang Star Restaurant',
      street: '1500 Bridge St',
      city: 'Dracut',
      category: 'MKPOICategoryRestaurant',
      lat: 42.6824,
      lng: -71.3007,
    },
    { name: 'No Id Cafe', category: 'MKPOICategoryCafe', lat: 42.68, lng: -71.3 },
    {
      id: 'I7FA9104C2D23F52C',
      name: 'Bangkok Market',
      street: '75 Chelmsford St',
      category: 'MKPOICategoryFoodMarket',
      lat: 42.63,
      lng: -71.32,
    },
    { id: 'IABC', name: 'Some Office', street: '1 Main St', lat: 42.64, lng: -71.31 },
    {
      id: 'I0DUPE',
      name: 'Lanxang Star',
      street: '1500 Bridge St',
      category: 'MKPOICategoryRestaurant',
      lat: 42.6825,
      lng: -71.3008,
    },
    {
      id: 'I0BRANCH',
      name: 'Lanxang Star Restaurant',
      street: '9 Far St',
      category: 'MKPOICategoryRestaurant',
      lat: 42.69,
      lng: -71.3007,
    },
    { id: 'X1', name: 'Dracut', city: 'Dracut', lat: 42.67, lng: -71.3 },
    { id: 'X2', name: 'Off The Map', category: 'MKPOICategoryCafe', lat: 95, lng: 0 },
    'junk',
  ]);
  assert.deepEqual(apple, [
    {
      name: 'Lanxang Star Restaurant',
      address: '1500 Bridge St, Dracut',
      lat: 42.6824,
      lng: -71.3007,
      ref: 'apple:I64EB217C811B5150',
      category: 'restaurant',
    },
    {
      name: 'Lanxang Star Restaurant',
      address: '9 Far St',
      lat: 42.69,
      lng: -71.3007,
      ref: 'apple:I0BRANCH',
      category: 'restaurant',
    },
  ]);
  for (const body of [null, {}, { elements: 'nope' }, []]) assert.deepEqual(overpassSpots(body), []);
  const osm = overpassSpots({
    elements: [
      {
        type: 'node',
        id: 1,
        lat: 42.64,
        lon: -71.31,
        tags: { name: 'China Star', 'addr:housenumber': '3', 'addr:street': 'Bridge St', 'addr:city': 'Lowell' },
      },
      { type: 'way', id: 2, center: { lat: 42.65, lon: -71.32 }, tags: { name: 'Cafe Way' } },
      { type: 'node', id: 1, lat: 42.64, lon: -71.31, tags: { name: 'China Star' } },
      { type: 'way', id: 3, lat: 42.65, lon: -71.32, tags: { name: 'No Center' } },
      { type: 'area', id: 4, lat: 42.65, lon: -71.32, tags: { name: 'Bad Type' } },
      { type: 'node', id: 5, lat: 42.65, lon: -71.32, tags: {} },
    ],
  });
  assert.deepEqual(
    osm.map(({ name, address, ref }) => [name, address, ref]),
    [
      ['China Star', '3 Bridge St, Lowell', 'N1'],
      ['Cafe Way', null, 'W2'],
    ]
  );
  const tracked = [{ name: 'Lanxang Star', lat: 42.6825, lng: -71.3008 }];
  assert.deepEqual(
    untracked([...apple, ...osm], tracked).map((spot) => spot.ref),
    ['apple:I0BRANCH', 'N1', 'W2']
  );
});

test('area search measures the map, asks overpass for the box, and keeps the middle first', () => {
  const box = { south: 42.6, west: -71.35, north: 42.66, east: -71.27 };
  assert.ok(Math.abs(boxWidth(box) - 0.06) < 1e-9, 'the taller side');
  const wide = { south: 42.6, west: -71.4, north: 42.66, east: -71.2 };
  assert.ok(Math.abs(boxWidth(wide) - 0.2 * Math.cos((42.63 * Math.PI) / 180)) < 1e-9, 'longitude narrows north');
  assert.ok(boxWidth(boxAround({ lat: 42.63, lng: -71.3 }, 1)) > SPOTS_MAX_WIDTH);
  assert.ok(Math.abs(boxWidth({ south: -1, west: 179.9, north: 1, east: -179.9 }) - 2) < 1e-9);
  const query = overpassQuery(box, 200);
  assert.match(query, /^\[out:json\]/);
  assert.match(query, /\(42\.60000,-71\.35000,42\.66000,-71\.27000\);\);out center 200;$/);
  const wrapped = overpassQuery({ south: -1, west: 179.9, north: 1, east: -179.9 }, 5);
  assert.match(wrapped, /\(-1\.00000,179\.90000,1\.00000,180\.00000\);/);
  assert.match(wrapped, /\(-1\.00000,-180\.00000,1\.00000,-179\.90000\);/);
  const spots = [
    { name: 'edge', lat: 42.6, lng: -71.35 },
    { name: 'middle', lat: 42.63, lng: -71.31 },
    { name: 'near', lat: 42.64, lng: -71.31 },
  ];
  assert.deepEqual(
    byCenter(spots, box).map((spot) => spot.name),
    ['middle', 'near', 'edge']
  );
  const across = [
    { name: 'west', lat: 0, lng: 179 },
    { name: 'dateline', lat: 0, lng: -179.95 },
  ];
  assert.deepEqual(byCenter(across, { south: -1, west: 179.8, north: 1, east: -179.8 })[0].name, 'dateline');
});
