import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJourney, cityAt, kmApart, MAX_TOUR, parseCities, spreadPins, tourMs, tourOf } from '../lib/journey.ts';
import { CITIES } from '../lib/globe/cities.ts';

const cities = parseCities(CITIES);
const spot = (lat, lng, firstOn = '2026-01-01', count = 1) => ({ lat, lng, firstOn, count });

test('the packed city list reads back whole', () => {
  assert.ok(cities.length > 8000);
  assert.ok(cities.every((c) => c.name && c.country && Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180 && c.people > 0));
});

test('cityAt says the city people would say', () => {
  const at = (lat, lng) => cityAt(cities, { lat, lng })?.name;
  assert.equal(at(34.0195, -118.4912), 'Los Angeles'); // Santa Monica
  assert.equal(at(40.7033, -73.9229), 'New York'); // Bushwick
  assert.equal(at(35.6595, 139.7005), 'Tokyo'); // Shibuya
  assert.equal(at(51.5226, -0.0719), 'London'); // Shoreditch
  assert.equal(at(44.9889, -93.2568), 'Minneapolis');
  assert.equal(cityAt(cities, { lat: 0, lng: -140 }), null);
});

test('buildJourney goes city to city in the order you first ate there', () => {
  const trip = buildJourney(
    [
      spot(35.6595, 139.7005, '2026-05-02', 3),
      spot(34.0195, -118.4912, '2026-01-04', 2),
      spot(34.05, -118.24, '2026-03-01', 5),
      spot(35.71, 139.79, '2026-05-01'),
    ],
    cities
  );
  assert.deepEqual(trip.stops.map((s) => [s.city, s.country, s.plates, s.pins.length]), [
    ['los angeles', 'united states', 7, 2],
    ['tokyo', 'japan', 4, 2],
  ]);
  assert.deepEqual([trip.spots, trip.cities, trip.countries], [4, 2, 2]);
});

test('spots far from any city still get a stop, and nearby ones share it', () => {
  const trip = buildJourney([spot(0, -140), spot(0.1, -140.1), spot(-40, -120)], cities);
  assert.equal(trip.stops.length, 2);
  assert.equal(trip.cities, 0);
  assert.equal(trip.countries, 0);
  assert.equal(buildJourney([], cities).stops.length, 0);
});

test('spreadPins keeps pins apart and near their city, across the date line too', () => {
  for (const middle of [{ lat: 34, lng: -118 }, { lat: -17, lng: 179.95 }]) {
    const pins = spreadPins(Array.from({ length: 12 }, () => ({ ...middle })), middle);
    for (const [i, a] of pins.entries()) {
      assert.ok(Math.abs(a.lng) <= 180);
      assert.ok(kmApart(a, middle) < 300);
      for (const b of pins.slice(i + 1)) assert.ok(kmApart(a, b) > 45);
    }
  }
});

test('the tour visits the busiest stops, in order', () => {
  const stops = Array.from({ length: 9 }, (_, i) => ({ plates: i === 2 ? 1 : 10 - i }));
  const tour = tourOf(stops);
  assert.equal(tour.length, MAX_TOUR);
  assert.deepEqual(tour, [0, 1, 3, 4, 5, 6]);
  assert.ok(tourMs(1) < tourMs(3) && tourMs(9) === tourMs(6));
});
