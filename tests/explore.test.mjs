import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hitTest, labelWidth, layoutPins, project, zoomOnto } from '../lib/mapLabels.ts';
import { appleSpots, overpassSpots, reviewLinks, telLink, websiteHost } from '../lib/places.ts';
import { spotKind } from '../lib/spotKind.ts';

test('a spot says what it is from its rating, the map, its name, then its kind of place', () => {
  const kind = (spot) => {
    const { emoji, label } = spotKind(spot);
    return `${emoji} ${label}`;
  };
  assert.equal(kind({ name: 'Joe', cuisine: 'japanese', cuisines: ['pizza'] }), '🍱 japanese');
  assert.equal(kind({ name: 'Joe', cuisine: 'other', cuisines: ['coffee_shop'] }), '☕ café');
  assert.equal(kind({ name: 'Joe', cuisines: ['regional', 'burger'] }), '🍔 burgers');
  assert.equal(kind({ name: 'The Rail', cuisines: ['cocktail'] }), '🍸 bar');
  assert.equal(kind({ name: "Sal's Pizzeria", category: 'restaurant' }), '🍕 pizza');
  assert.equal(kind({ name: 'Lanna Thai Café' }), '🍛 thai');
  assert.equal(kind({ name: 'Cafe Rio Mexican Grill' }), '🌮 mexican');
  assert.equal(kind({ name: 'Crème Brûlée Bakery' }), '🥐 bakery');
  assert.equal(kind({ name: "Chili's Grill & Bar", category: 'MKPOICategoryRestaurant' }), '🍴 restaurant');
  assert.equal(kind({ name: 'Night Owl', category: 'nightlife' }), '🍸 bar');
  assert.equal(kind({ name: 'Night Owl', category: 'MKPOICategoryCafe' }), '☕ café');
  assert.equal(kind({ name: 'Somewhere', category: 'fast_food' }), '🍔 fast food');
  assert.equal(kind({ name: 'Somewhere', category: 'museum' }), '🍴 restaurant');
});

const view = { latitude: 42.64, longitude: -71.31, latitudeDelta: 0.02, longitudeDelta: 0.02, width: 400, height: 800 };
const spot = (id, lat, lng, extra = {}) => ({ id, lat, lng, name: id, kind: 'badge', rank: 0, z: 1, ...extra });
/** Where a pin's body and name are on screen. */
const rects = (pin) => {
  const left = pin.x - pin.anchor.x * pin.width;
  const top = pin.y - pin.anchor.y * pin.height;
  const at = (r) => ({ left: r.left + left, top: r.top + top, right: r.right + left, bottom: r.bottom + top });
  return [at(pin.body), at(pin.label)];
};
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('every spot on the map gets a pin with its name, or joins a nearby pin that says how many more', () => {
  const grid = Array.from({ length: 60 }, (_, i) =>
    spot(`spot ${i}`, 42.632 + (i % 6) * 0.003, -71.318 + Math.floor(i / 6) * 0.0018, {
      kind: i % 3 ? 'badge' : 'pill',
      rank: i % 3 ? 0 : 1 + (i % 5),
    })
  );
  const pins = layoutPins(grid, view);
  assert.deepEqual(pins.flatMap((p) => p.ids).sort(), grid.map((s) => s.id).sort());
  assert.ok(pins.length > 20, `only ${pins.length} pins`);
  for (const pin of pins) {
    assert.equal(pin.id, pin.ids.length > 1 ? `group:${pin.spot}` : pin.spot);
    const [body, label] = rects(pin);
    assert.ok(label.left >= 0 && label.right <= view.width && label.top >= 0 && label.bottom <= view.height);
    assert.ok(body.left < pin.x && pin.x < body.right && body.top <= pin.y && pin.y <= body.bottom + 0.01);
    for (const other of pins) {
      if (other === pin) continue;
      for (const a of rects(pin)) for (const b of rects(other)) assert.ok(!overlap(a, b), `${pin.id} / ${other.id}`);
    }
  }
  assert.deepEqual(layoutPins([spot('far', 43, -71.31)], view), []);
  assert.deepEqual(layoutPins(grid, { ...view, width: 0 }), []);
});

test('a name goes below its pin, else beside or above it, wherever it stays on screen', () => {
  const [middle] = layoutPins([spot('Joe’s Pizza', 42.64, -71.31, { kind: 'pill' })], view);
  assert.equal(middle.side, 'below');
  assert.equal(middle.name, 'joe’s pizza');
  const right = -71.32 + (395 / 400) * 0.02;
  const [edge] = layoutPins([spot('A Very Long Restaurant Name', 42.64, right, { kind: 'pill' })], view);
  assert.equal(edge.side, 'left');
  assert.ok(rects(edge)[1].left >= 0);
  const bottom = 42.64 - (view.latitudeDelta / view.height) * 395;
  assert.equal(layoutPins([spot('low', bottom, -71.31)], view)[0].side, 'above');
});

test('crowded spots join the higher rated pin, and the picked one always gets its own', () => {
  const rated = spot('rated', 42.64, -71.31, { kind: 'pill', rank: 5.2, z: 4 });
  const plain = spot('plain', 42.64001, -71.31);
  const [group, ...rest] = layoutPins([plain, rated], view);
  assert.equal(rest.length, 0);
  assert.equal(group.id, 'group:rated');
  assert.deepEqual(group.ids, ['rated', 'plain']);
  assert.ok(group.label.right - group.label.left >= labelWidth('rated +1'));

  const picked = layoutPins([plain, rated], view, 'plain');
  assert.deepEqual(picked.map((p) => [p.id, p.z]).sort(), [
    ['plain', 10],
    ['rated', 4],
  ]);
  // On top where they touch, so a tap there opens it.
  const at = project(view, 42.64, -71.31);
  assert.equal(hitTest(picked, at.x, at.y).id, 'plain');

  // Picking a spot with its own pin keeps the pin as it was, so it doesn't flash.
  const apart = [rated, spot('apart', 42.645, -71.305)];
  const before = layoutPins(apart, view).find((p) => p.id === 'apart');
  const after = layoutPins(apart, view, 'apart').find((p) => p.id === 'apart');
  assert.equal(after.key, before.key);
  assert.equal(after.z, 10);
});

test('a tap finds the pin under it, by its body or its name, and nothing on empty map', () => {
  const pins = layoutPins([spot('rated', 42.64, -71.31, { kind: 'pill', rank: 5 })], view);
  const [body, label] = rects(pins[0]);
  const middle = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
  assert.equal(hitTest(pins, ...middle(body))?.id, 'rated');
  assert.equal(hitTest(pins, ...middle(label))?.id, 'rated');
  assert.equal(hitTest(pins, body.right + 6, middle(body)[1])?.id, 'rated');
  assert.equal(hitTest(pins, body.right + 20, middle(body)[1]), null);
  assert.equal(hitTest(pins, 50, 50), null);
});

test('tapping a crowded pin zooms in to spread its spots apart, unless they share a building', () => {
  const points = [
    { lat: 42.64, lng: -71.31 },
    { lat: 42.642, lng: -71.309 },
  ];
  const zoom = zoomOnto(points, view);
  assert.ok(Math.abs(zoom.latitude - 42.641) < 1e-9 && Math.abs(zoom.longitude - -71.3095) < 1e-9);
  assert.ok(Math.abs(zoom.latitudeDelta - 0.006) < 1e-9);
  assert.equal(zoom.longitudeDelta, zoom.latitudeDelta);
  const close = { ...view, latitudeDelta: 0.0015, longitudeDelta: 0.0015 };
  assert.equal(zoomOnto([points[0], { lat: 42.64001, lng: -71.31 }], close), null);
});

test('spots keep what the map knows: kind of place, cuisines, a phone and a safe website', () => {
  const [apple] = appleSpots([
    {
      id: 'I64EB217C811B5150',
      name: 'Lanxang Star Restaurant',
      street: '1500 Bridge St',
      category: 'MKPOICategoryRestaurant',
      phone: '+1 (978) 555-0100',
      url: 'www.lanxangstar.com',
      lat: 42.6824,
      lng: -71.3007,
    },
  ]);
  assert.equal(apple.category, 'restaurant');
  assert.equal(apple.phone, '+1 (978) 555-0100');
  assert.equal(apple.website, 'https://www.lanxangstar.com');
  const bad = appleSpots([
    {
      id: 'I0BAD',
      name: 'Odd Spot',
      category: 'MKPOICategoryCafe',
      phone: '12',
      url: 'javascript:alert(1)',
      lat: 42.68,
      lng: -71.3,
    },
  ]);
  assert.deepEqual(bad[0], {
    name: 'Odd Spot',
    address: null,
    lat: 42.68,
    lng: -71.3,
    ref: 'apple:I0BAD',
    category: 'cafe',
  });
  const osm = overpassSpots({
    elements: [
      {
        type: 'node',
        id: 7,
        lat: 42.64,
        lon: -71.31,
        tags: {
          name: 'Burger Barn',
          amenity: 'fast_food',
          cuisine: 'Burger;American; ;<b>',
          'contact:phone': '+1 978 555 0199;+1 978 555 0198',
          website: 'http://burgerbarn.example/menu',
        },
      },
      {
        type: 'node',
        id: 8,
        lat: 42.64,
        lon: -71.31,
        tags: { name: 'Plain', website: 'not a site', phone: 'call us' },
      },
    ],
  });
  assert.equal(osm[0].category, 'fast_food');
  assert.deepEqual(osm[0].cuisines, ['burger', 'american']);
  assert.equal(osm[0].phone, '+1 978 555 0199');
  assert.equal(osm[0].website, 'http://burgerbarn.example/menu');
  assert.deepEqual(Object.keys(osm[1]).sort(), ['address', 'lat', 'lng', 'name', 'ref']);
  assert.equal(telLink('+1 (978) 555-0100'), 'tel:+19785550100');
  assert.equal(websiteHost('https://www.JoesPizza.com/menu?x=1'), 'joespizza.com');
});

test('ratings and reviews open the place itself on apple maps or google maps', () => {
  const place = { name: 'Lanxang Star & Co', address: '1500 Bridge St, Dracut', lat: 42.6824, lng: -71.3007 };
  assert.deepEqual(reviewLinks(place, 'ios'), [
    'https://maps.apple.com/?q=Lanxang%20Star%20%26%20Co&sll=42.682400,-71.300700&z=18',
  ]);
  assert.deepEqual(reviewLinks(place, 'android'), [
    'https://www.google.com/maps/search/?api=1&query=Lanxang%20Star%20%26%20Co%2C%201500%20Bridge%20St%2C%20Dracut',
  ]);
  assert.deepEqual(reviewLinks({ ...place, lat: null, lng: null }, 'ios'), [
    'https://maps.apple.com/?q=Lanxang%20Star%20%26%20Co',
  ]);
});
