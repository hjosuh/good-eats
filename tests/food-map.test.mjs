import test from 'node:test';
import assert from 'node:assert/strict';
import { foodSpots, heatPoints, mapFocus, rangeStart, spotKey } from '../lib/foodMap.ts';

const plate = (id, eaten_on, extra) => ({
  id,
  eaten_on,
  place_id: null,
  location_name: null,
  location_lat: null,
  location_lng: null,
  ...extra,
});

test('rangeStart covers this month, this year or everything', () => {
  assert.equal(rangeStart('month', '2026-12-15'), '2026-12-01');
  assert.equal(rangeStart('year', '2026-12-15'), '2026-01-01');
  assert.equal(rangeStart('all', '2026-12-15'), null);
});

test('spotKey groups by rated spot, else by name and rounded position', () => {
  assert.equal(spotKey(plate('a', '2026-12-01')), null);
  assert.equal(spotKey(plate('a', '2026-12-01', { location_lat: 91, location_lng: 0 })), null);
  assert.equal(spotKey(plate('a', '2026-12-01', { place_id: 'p1', location_lat: 1, location_lng: 2 })), 'place:p1');
  assert.equal(
    spotKey(plate('a', '2026-12-01', { location_name: ' Joe’s ', location_lat: 40.71234, location_lng: -74.00061 })),
    'pin:joe’s:40.712:-74.001'
  );
});

test('foodSpots counts plates per spot, most first, and keeps the latest name', () => {
  const spots = foodSpots([
    plate('1', '2026-12-01', { place_id: 'p1', location_name: 'Joe', location_lat: 40.7, location_lng: -74 }),
    plate('2', '2026-12-05', { place_id: 'p1', location_name: "Joe's Pizza", location_lat: 40.702, location_lng: -74.002 }),
    plate('3', '2026-12-03', { location_name: 'home', location_lat: 40.8, location_lng: -73.9 }),
    plate('4', '2026-12-04'),
  ]);
  assert.equal(spots.length, 2);
  assert.equal(spots[0].name, "Joe's Pizza");
  assert.equal(spots[0].count, 2);
  assert.equal(spots[0].firstOn, '2026-12-01');
  assert.equal(spots[0].lastOn, '2026-12-05');
  assert.deepEqual(spots[0].plateIds, ['1', '2']);
  assert.ok(Math.abs(spots[0].lat - 40.701) < 1e-9);
  assert.equal(spots[1].name, 'home');
});

test('heatPoints weighs the busiest spot as 1', () => {
  const spots = foodSpots([
    plate('1', '2026-12-01', { place_id: 'a', location_lat: 1, location_lng: 1 }),
    plate('2', '2026-12-02', { place_id: 'a', location_lat: 1, location_lng: 1 }),
    plate('3', '2026-12-02', { place_id: 'b', location_lat: 2, location_lng: 2 }),
  ]);
  assert.deepEqual(heatPoints(spots).map((p) => p.w), [1, 0.5]);
  assert.deepEqual(heatPoints([]), []);
});

test('mapFocus frames the spots near your most frequent one and ignores far trips', () => {
  const spots = foodSpots([
    plate('1', '2026-12-01', { place_id: 'a', location_lat: 40.7, location_lng: -74 }),
    plate('2', '2026-12-02', { place_id: 'a', location_lat: 40.7, location_lng: -74 }),
    plate('3', '2026-12-02', { place_id: 'b', location_lat: 40.8, location_lng: -73.9 }),
    plate('4', '2026-12-03', { place_id: 'c', location_lat: 48.85, location_lng: 2.35 }),
  ]);
  const focus = mapFocus(spots);
  assert.ok(focus);
  assert.ok(Math.abs(focus.lat - 40.75) < 1e-9);
  assert.ok(Math.abs(focus.lng + 73.95) < 1e-9);
  assert.ok(focus.span > 0.1 && focus.span < 0.2);
  assert.equal(mapFocus([]), null);
  assert.equal(mapFocus(foodSpots([plate('1', '2026-12-01', { place_id: 'a', location_lat: 1, location_lng: 1 })])).span, 0.02);
});
