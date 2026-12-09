import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays,
  dayLabel,
  filePlate,
  mealAvailable,
  mealLabel,
  mealOfHour,
  plateMeal,
  shortDate,
  shortDay,
  validDay,
} from '../lib/meals.ts';
import { calendarDays, monthStart, nextMonth, plateMonths, prevMonth } from '../lib/memories.ts';
import {
  distanceMeters,
  formatDistance,
  isPinned,
  mapLinks,
  parsePlaces,
  photonLanguage,
  placeAt,
  placeOfPost,
  usesMiles,
} from '../lib/places.ts';
import { appleMusicUrl, parseSongResults, storefront } from '../lib/postMetadata.ts';
import { createPlaceCache, reverseKey, searchKey } from '../lib/placeCache.ts';
import { reactionSummary } from '../lib/responses.ts';
import { revealDelta } from '../lib/reveal.ts';
import { mostVisible, parsePreviewUrl, previewLookupUrl } from '../lib/songPreview.ts';
import { activeStop, clampZoom, zoomLabel, zoomStops } from '../lib/zoom.ts';

test('calendar preserves local posting dates, leap days, and weekday alignment', () => {
  const days = calendarDays('2024-02-01');
  assert.deepEqual(days.slice(0, 5), [null, null, null, null, '2024-02-01']);
  assert.equal(days.filter(Boolean).length, 29);
  assert.equal(days.indexOf('2024-02-29') % 7, 4);
  assert.equal(days.length % 7, 0);
  assert.equal(calendarDays('2025-02-01').filter(Boolean).length, 28);
  assert.equal(calendarDays('2026-11-01')[0], '2026-11-01');
  assert.equal(monthStart('2026-12-31'), '2026-12-01');
  assert.equal(nextMonth('2026-12-01'), '2027-01-01');
  assert.equal(prevMonth('2026-12-01'), '2026-11-01');
  assert.equal(prevMonth('2027-01-01'), '2026-12-01');
});

test('plates group into months newest first, and the current month is always there', () => {
  const plates = [{ eaten_on: '2026-10-03' }, { eaten_on: '2026-12-02' }, { eaten_on: '2026-10-30' }, { eaten_on: '2026-07-01' }];
  assert.deepEqual(
    plateMonths(plates, '2026-12-01').map((m) => [m.date, m.posts.length]),
    [['2026-12-01', 1], ['2026-10-01', 2], ['2026-07-01', 1]]
  );
  // Months with nothing in them are skipped, except the current one.
  assert.deepEqual(
    plateMonths([{ eaten_on: '2026-10-03' }], '2026-12-01').map((m) => [m.date, m.posts.length]),
    [['2026-12-01', 0], ['2026-10-01', 1]]
  );
  assert.deepEqual(plateMonths([], '2026-12-01'), [{ date: '2026-12-01', posts: [] }]);
});

test('meals are bucketed by the hour, and a plate reads its own clock before its upload time', () => {
  const buckets = Array.from({ length: 24 }, (_, h) => mealOfHour(h));
  assert.deepEqual(buckets.slice(0, 5), ['late', 'late', 'late', 'late', 'breakfast']);
  assert.equal(buckets[10], 'breakfast');
  assert.equal(buckets[11], 'lunch');
  assert.equal(buckets[14], 'lunch');
  assert.equal(buckets[15], 'snack');
  assert.equal(buckets[17], 'dinner');
  assert.equal(buckets[21], 'dinner');
  assert.equal(buckets[22], 'late');
  assert.equal(mealLabel(new Date(2026, 11, 9, 23)), 'late night grubby');
  assert.equal(mealLabel(new Date(2026, 11, 9, 12, 30)), 'lunch');

  const uploaded = new Date(2026, 11, 9, 21).toISOString();
  assert.equal(plateMeal({ created_at: uploaded, local_hour: 8 }), 'breakfast');
  assert.equal(plateMeal({ created_at: uploaded, local_hour: 0 }), 'late night grubby');
  assert.equal(plateMeal({ created_at: uploaded, local_hour: null }), 'dinner');
  assert.equal(plateMeal({ created_at: uploaded }), 'dinner');
  assert.equal(plateMeal({ created_at: uploaded, local_hour: 31 }), 'dinner');
});

test('a late plate is filed under the day and meal that were picked, and a normal post follows the clock', () => {
  const evening = new Date(2026, 11, 9, 19, 42);

  // Nothing picked: exactly what posting has always done.
  assert.deepEqual(filePlate(null, null, evening), { eatenOn: '2026-12-09', hour: 19, backdated: false });
  // Picking the meal it already is, or today by name, is still a normal post.
  assert.deepEqual(filePlate('2026-12-09', 'dinner', evening), { eatenOn: '2026-12-09', hour: 19, backdated: false });
  // A missed meal earlier today, and a whole missed day, land in that slot's representative hour.
  assert.deepEqual(filePlate(null, 'breakfast', evening), { eatenOn: '2026-12-09', hour: 8, backdated: true });
  assert.deepEqual(filePlate('2026-12-07', null, evening), { eatenOn: '2026-12-07', hour: 19, backdated: true });
  assert.deepEqual(filePlate('2026-11-30', 'lunch', evening), { eatenOn: '2026-11-30', hour: 12, backdated: true });
  assert.deepEqual(filePlate('2026-12-08', 'late', evening), { eatenOn: '2026-12-08', hour: 23, backdated: true });
  // Every filed hour belongs to the meal that was picked.
  for (const slot of ['breakfast', 'lunch', 'snack', 'dinner', 'late']) {
    assert.equal(mealOfHour(filePlate('2026-12-01', slot, evening).hour), slot);
  }
  // Posting after midnight with nothing picked lands on the new day; a day picked earlier stays late.
  const afterMidnight = new Date(2026, 11, 10, 0, 5);
  assert.deepEqual(filePlate(null, null, afterMidnight), { eatenOn: '2026-12-10', hour: 0, backdated: false });
  assert.deepEqual(filePlate('2026-12-09', null, afterMidnight), { eatenOn: '2026-12-09', hour: 23, backdated: true });
});

test('only meals that have started can be logged for today, but any meal can be logged for a past day', () => {
  const morning = new Date(2026, 11, 9, 9, 0);
  assert.equal(mealAvailable('breakfast', null, morning), true);
  assert.equal(mealAvailable('lunch', null, morning), false);
  assert.equal(mealAvailable('dinner', '2026-12-09', morning), false);
  assert.equal(mealAvailable('late', null, morning), true);
  assert.equal(mealAvailable('dinner', '2026-12-08', morning), true);
  assert.equal(mealAvailable('lunch', '2026-12-08', new Date(2026, 11, 9, 1)), true);
  assert.equal(mealAvailable('breakfast', null, new Date(2026, 11, 9, 3, 59)), false);
  assert.equal(mealAvailable('breakfast', null, new Date(2026, 11, 9, 4)), true);
});

test('late-plate days must be real, recent enough, and not in the future', () => {
  const today = '2026-12-09';
  assert.equal(validDay('2026-12-09', today), '2026-12-09');
  assert.equal(validDay('2026-12-08', today), '2026-12-08');
  assert.equal(validDay('2020-01-01', today), '2020-01-01');
  assert.equal(validDay('2019-12-31', today), null);
  assert.equal(validDay('2026-12-10', today), null);
  assert.equal(validDay('2026-02-30', today), null);
  assert.equal(validDay('2026-13-01', today), null);
  assert.equal(validDay('2024-02-29', today), '2024-02-29');
  assert.equal(validDay('2025-02-29', today), null);
  assert.equal(validDay('12/08/2026', today), null);
  assert.equal(validDay('2026-12-08T00:00:00', today), null);
  assert.equal(validDay(undefined, today), null);
  assert.equal(validDay(['2026-12-08'], today), null);

  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');

  assert.equal(dayLabel('2026-12-09', today, 'en-US'), 'today');
  assert.equal(dayLabel('2026-12-08', today, 'en-US'), 'yesterday');
  assert.equal(dayLabel('2026-12-03', today, 'en-US'), 'thursday, dec 3');
  assert.equal(dayLabel('2025-12-24', today, 'en-US'), 'wed, dec 24, 2025');
  // Yesterday is worked out by the calendar, so it holds across a month and a year boundary.
  assert.equal(dayLabel('2026-12-31', '2027-01-01', 'en-US'), 'yesterday');

  assert.equal(shortDay('2026-12-09', today, 'en-US'), 'today');
  assert.equal(shortDay('2026-12-08', today, 'en-US'), 'yesterday');
  assert.equal(shortDay('2026-12-03', today, 'en-US'), 'dec 3');
  assert.equal(shortDay('2025-12-24', today, 'en-US'), 'dec 24, 2025');
  assert.equal(shortDay('2026-12-31', '2027-01-01', 'en-US'), 'yesterday');
});

test('a bare calendar day is never shifted by the time zone', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.equal(shortDate('2026-12-09'), shortDate(new Date(2026, 11, 9, 12)));
    assert.match(shortDate('2026-12-09'), /9/);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('Apple Music song links are canonicalized without tracking parameters', () => {
  assert.equal(appleMusicUrl('  '), null);
  assert.equal(
    appleMusicUrl(' https://music.apple.com/us/album/test-album/123?i=456&ls=1#share '),
    'https://music.apple.com/us/album/test-album/123?i=456'
  );
  assert.equal(
    appleMusicUrl('https://music.apple.com/gb/song/test-song/456?l=en'),
    'https://music.apple.com/gb/song/test-song/456'
  );
  assert.equal(appleMusicUrl('https://music.apple.com/us/song/456'), 'https://music.apple.com/us/song/456');
});

test('non-song, unsafe, or non-Apple Music links are rejected', () => {
  for (const input of [
    'not a link',
    'http://music.apple.com/us/song/song/123',
    'https://music.apple.com.evil.invalid/us/song/song/123',
    'https://music.apple.com@evil.invalid/us/song/song/123',
    'https://name:password@music.apple.com/us/song/song/123',
    'https://music.apple.com:8443/us/song/song/123',
    'https://music.apple.com/us/album/album/123',
    'https://music.apple.com/us/album/album/123?i=oops',
    'https://music.apple.com/us/playlist/playlist/123',
    'https://open.spotify.com/track/123',
    'javascript:alert(1)',
  ]) {
    assert.throws(() => appleMusicUrl(input), /apple music song link/);
  }
});

const track = (properties, coordinates) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });
const joes = {
  name: "Joe's Pizza",
  housenumber: '7',
  street: 'Carmine Street',
  city: 'New York',
  state: 'New York',
  country: 'United States',
};

test('song search results become songs that satisfy the posts constraints', () => {
  const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/ab/cd/source';
  const songs = parseSongResults({
    resultCount: 7,
    results: [
      {
        kind: 'song',
        trackName: 'Espresso',
        artistName: 'Sabrina Carpenter',
        trackViewUrl: 'https://music.apple.com/us/album/espresso/1744839100?i=1744839288&uo=4',
        artworkUrl100: `${art}/100x100bb.jpg`,
      },
      {
        kind: 'song',
        trackName: 'ESPRESSO',
        artistName: 'sabrina carpenter',
        trackViewUrl: 'https://music.apple.com/us/album/espresso-sped-up/1?i=2',
      },
      {
        kind: 'music-video',
        trackName: 'A video',
        artistName: 'Someone',
        trackViewUrl: 'https://music.apple.com/us/music-video/a/9',
      },
      {
        kind: 'song',
        trackName: 'Elsewhere',
        artistName: 'Someone',
        trackViewUrl: 'https://example.com/us/album/x/1?i=2',
      },
      {
        kind: 'song',
        trackName: 'No art',
        artistName: 'Someone',
        trackViewUrl: 'https://music.apple.com/us/song/no-art/123',
        artworkUrl100: 'https://example.com/100x100bb.jpg',
      },
      {
        kind: 'song',
        trackName: 'x'.repeat(200),
        artistName: 'Long',
        trackViewUrl: 'https://music.apple.com/us/song/long/5',
      },
      null,
    ],
  });
  assert.deepEqual(
    songs.map(({ title, artist, url, artworkUrl }) => [title, artist, url, artworkUrl]),
    [
      [
        'Espresso',
        'Sabrina Carpenter',
        'https://music.apple.com/us/album/espresso/1744839100?i=1744839288',
        `${art}/240x240bb.jpg`,
      ],
      ['No art', 'Someone', 'https://music.apple.com/us/song/no-art/123', null],
      ['x'.repeat(160), 'Long', 'https://music.apple.com/us/song/long/5', null],
    ]
  );
  for (const body of [undefined, null, {}, { results: 'nope' }, { results: [1, 'a', null] }]) {
    assert.deepEqual(parseSongResults(body), []);
  }
});

test('the music storefront follows the device region and defaults to the US', () => {
  assert.equal(storefront('en-US'), 'US');
  assert.equal(storefront('en_gb'), 'GB');
  assert.equal(storefront('fr-CA'), 'CA');
  assert.equal(storefront('zh-Hant-TW'), 'TW');
  assert.equal(storefront('en'), 'US');
  assert.equal(storefront(undefined), 'US');
});

test('place search results become named places with short addresses', () => {
  const longName = 'a'.repeat(130);
  const hits = parsePlaces({
    features: [
      track({ ...joes, extent: [-74.0022, 40.7308, -74.0019, 40.7304] }, [-74.00209, 40.73061]),
      track(joes, [-74.0021, 40.7307]),
      track(
        { name: 'Paris', state: 'Île-de-France', country: 'France', extent: [2.2241, 48.9022, 2.4699, 48.8155] },
        [2.3522, 48.8566]
      ),
      track({ street: 'Bleecker Street', city: 'New York', country: 'United States' }, [-74.003, 40.7312]),
      track({ name: longName }, [1, 1]),
      track({ name: 'Off the map' }, [200, 10]),
      track({}, [1, 1]),
      null,
      { geometry: { coordinates: [1] } },
    ],
  });
  assert.deepEqual(
    hits.map(({ name, address }) => [name, address]),
    [
      ["Joe's Pizza", '7 Carmine Street, New York, United States'],
      ['Paris', 'Île-de-France, France'],
      ['Bleecker Street', 'New York, United States'],
      [`${'a'.repeat(119)}…`, null],
    ]
  );
  assert.deepEqual([hits[0].lat, hits[0].lng], [40.73061, -74.00209]);
  assert.equal(hits[0].span, 0.006);
  assert.ok(Math.abs(hits[1].span - 0.2458 * 1.6) < 1e-9);
  assert.equal(hits[3].span, 0.008);
  for (const body of [undefined, null, {}, { features: 'nope' }]) assert.deepEqual(parsePlaces(body), []);
});

test('a search from nearby puts the closest matching places to eat first and countries last', () => {
  const lowell = { lat: 42.6334, lng: -71.3162 };
  const osm = (type, id, key, value) => ({ osm_type: type, osm_id: id, osm_key: key, osm_value: value });
  const eat = (id) => osm('N', id, 'amenity', 'restaurant');
  const lowellMa = { city: 'Lowell', state: 'Massachusetts', country: 'United States' };
  const body = {
    features: [
      track({ name: 'China', type: 'country', ...osm('R', 270056, 'place', 'country') }, [103.8, 35]),
      track(
        { name: 'Chinatown', type: 'district', city: 'Boston', ...osm('R', 1, 'place', 'suburb') },
        [-71.0621, 42.3493]
      ),
      track({ name: 'Golden Dragon', type: 'house', ...eat(2), ...lowellMa }, [-71.3101, 42.6334]),
      track(
        { name: 'China Trade Gate', type: 'house', ...osm('W', 3, 'building', 'yes'), ...lowellMa },
        [-71.2918, 42.6334]
      ),
      track(
        { name: 'China Star', type: 'house', housenumber: '1', street: 'Bridge St', ...eat(4), ...lowellMa },
        [-71.2782, 42.6334]
      ),
      track(
        { name: 'China Star', type: 'house', housenumber: '3', street: 'Bridge St', ...eat(4), ...lowellMa },
        [-71.2782, 42.6334]
      ),
      track(
        { name: 'China Street', type: 'street', ...osm('W', 5, 'highway', 'residential'), ...lowellMa },
        [-71.315, 42.634]
      ),
      track({ name: 'China Buffet', type: 'house', ...eat(6), ...lowellMa }, [-71.302, 42.6334]),
    ],
  };
  assert.deepEqual(
    parsePlaces(body, { query: 'china', near: lowell }).map((hit) => hit.name),
    ['China Buffet', 'China Street', 'China Star', 'China Trade Gate', 'Chinatown', 'China'],
    'a place not named like the search is left out'
  );
  assert.equal(parsePlaces(body, { query: 'china' })[0].name, 'China', 'without a location, the geocoder order stays');

  const chain = {
    features: [
      track({ name: 'McDonalds', type: 'house', ...osm('N', 7, 'amenity', 'fast_food') }, [-71.12, 42.6334]),
      track({ name: 'McDonald’s', type: 'house', ...osm('N', 8, 'amenity', 'fast_food') }, [-71.305, 42.6334]),
      track({ name: 'Café Mcdonalds', type: 'house', ...osm('N', 9, 'amenity', 'cafe') }, [-71.29, 42.6334]),
      track({ name: 'McDonald’s', type: 'house', ...osm('W', 10, 'building', 'retail') }, [-71.3051, 42.6334]),
    ],
  };
  assert.deepEqual(
    parsePlaces(chain, { query: "mcdonald's cafe", near: lowell }).map((hit) => hit.name),
    ['Café Mcdonalds', 'McDonald’s', 'McDonalds']
  );
});

const lanxang = {
  id: 'I64EB217C811B5150',
  name: 'Lanxang Star Restaurant',
  street: '1500 Bridge St',
  city: 'Dracut',
  state: 'MA',
  country: 'United States',
  category: 'MKPOICategoryRestaurant',
  lat: 42.6824,
  lng: -71.3007,
};

test('a restaurant only Apple Maps knows is found by name, from home or across the country', () => {
  const lowell = { lat: 42.6334, lng: -71.3162 };
  const newYork = { lat: 40.7128, lng: -74.006 };
  const eat = (name, id, lng) =>
    track({ name, type: 'house', osm_type: 'N', osm_id: id, osm_key: 'amenity', osm_value: 'restaurant' }, [
      lng,
      42.64,
    ]);
  // OpenStreetMap doesn't have it, so Photon answers with whatever restaurants are close.
  const photon = {
    features: [eat('Lowell Restaurant', 1, -71.31), eat('Star Diner', 2, -71.3), eat('Golden Star', 3, -71.32)],
  };
  const apple = [lanxang, { name: 'Lanxang Star', lat: 42.6824, lng: -71.3007 }, { name: 'Nowhere', lat: 200, lng: 0 }];
  for (const near of [lowell, newYork, null]) {
    for (const query of ['lanxang star restaurant', 'lanxang star rest', 'Lanxang']) {
      const hits = parsePlaces(photon, { query, near, apple });
      assert.equal(hits[0].name, 'Lanxang Star Restaurant', `${query} from ${JSON.stringify(near)}`);
      assert.equal(hits[0].ref, 'apple:I64EB217C811B5150');
      assert.equal(hits[0].address, '1500 Bridge St, Dracut, MA, United States');
      assert.ok(!hits.some((hit) => /Lowell Restaurant|Golden Star/.test(hit.name)), 'other restaurants are left out');
    }
  }
  // Only the half-typed generic word may be a prefix; "star" still has to be in the name.
  assert.deepEqual(
    parsePlaces(photon, { query: 'star rest', near: lowell, apple }).map((hit) => hit.name),
    ['Golden Star', 'Star Diner', 'Lanxang Star Restaurant', 'Lanxang Star']
  );
  // With nothing named like the search, the nearest results are still offered.
  assert.equal(parsePlaces(photon, { query: 'zzz', near: lowell }).length, 3);
});

test('a place both maps know is shown once, under its OpenStreetMap ref', () => {
  const lowell = { lat: 42.6334, lng: -71.3162 };
  const photon = {
    features: [
      track(
        { name: 'Lanxang Star', type: 'house', osm_type: 'N', osm_id: 77, osm_key: 'amenity', osm_value: 'restaurant' },
        [-71.3009, 42.6826]
      ),
      track(
        { name: 'Lanxang Star', type: 'house', osm_type: 'N', osm_id: 78, osm_key: 'amenity', osm_value: 'restaurant' },
        [-73.99, 40.75]
      ),
    ],
  };
  const hits = parsePlaces(photon, { query: 'lanxang star', near: lowell, apple: [lanxang] });
  assert.deepEqual(
    hits.map((hit) => [hit.name, hit.ref]),
    [
      ['Lanxang Star Restaurant', 'N77'],
      ['Lanxang Star', 'N78'],
    ],
    'the far namesake is a different place'
  );
  // Without an id (before iOS 18) Apple's places can still be posted, but not rated.
  const [unrated] = parsePlaces(null, { query: 'lanxang', apple: [{ ...lanxang, id: undefined }] });
  assert.equal(unrated.ref, undefined);
  assert.equal(parsePlaces(null, { query: 'x', apple: [{ ...lanxang, id: 'bad id!' }] })[0].ref, undefined);
  // Apple names towns and countries after themselves; those are places, not venues.
  const [town] = parsePlaces(null, {
    query: 'dracut',
    apple: [{ name: 'Dracut', city: 'Dracut', state: 'MA', lat: 42.67, lng: -71.3 }],
  });
  assert.deepEqual([town.name, town.address, town.ref, town.span], ['Dracut', 'MA', undefined, 0.08]);
});

test('distances read in the local unit, short on screen and spelled out for screen readers', () => {
  assert.equal(formatDistance(5, true), '50 ft');
  assert.equal(formatDistance(30, true), '100 ft');
  assert.equal(formatDistance(158, true), '500 ft');
  assert.equal(formatDistance(161, true), '0.1 mi');
  assert.equal(formatDistance(1287, true), '0.8 mi');
  assert.equal(formatDistance(1609.344, true), '1 mi');
  assert.equal(formatDistance(19312, true), '12 mi');
  assert.equal(formatDistance(1287, true, true), '0.8 miles');
  assert.equal(formatDistance(340, false), '340 m');
  assert.equal(formatDistance(996, false), '1 km');
  assert.equal(formatDistance(2400, false), '2.4 km');
  assert.equal(formatDistance(2_000_000, false), '2,000 km');
  assert.equal(formatDistance(2400, false, true), '2.4 kilometers');
  assert.equal(formatDistance(Number.NaN, true), '');
  assert.equal(usesMiles('en-US'), true);
  assert.equal(usesMiles('en_GB'), true);
  assert.equal(usesMiles('fr-FR'), false);
  assert.equal(usesMiles('zh-Hant-TW'), false);
  assert.equal(usesMiles(undefined), true);
});

test('a tap on a venue snaps to it, otherwise the pin stays and is named by its street', () => {
  const next = track(joes, [-74.00209, 40.73061]);
  const farther = track({ name: 'Corner Cafe', street: 'Bleecker Street' }, [-74.00215, 40.73064]);
  const onVenue = { lat: 40.73065, lng: -74.00205 };
  assert.ok(distanceMeters(onVenue, { lat: 40.73061, lng: -74.00209 }) < 10);
  assert.deepEqual(placeAt({ features: [farther, next] }, onVenue), {
    name: "Joe's Pizza",
    address: '7 Carmine Street, New York, United States',
    lat: 40.73061,
    lng: -74.00209,
  });

  const street = track(
    { street: 'Bleecker Street', city: 'New York', state: 'New York', country: 'United States' },
    [-74.00302, 40.73001]
  );
  const empty = { lat: 40.73, lng: -74.003 };
  assert.ok(distanceMeters(empty, { lat: 40.73061, lng: -74.00209 }) > 35);
  assert.deepEqual(placeAt({ features: [street, next] }, empty), {
    name: 'Bleecker Street',
    address: 'New York, United States',
    lat: 40.73,
    lng: -74.003,
  });

  assert.deepEqual(placeAt({ features: [] }, empty), { name: 'dropped pin', address: null, ...empty });
  assert.deepEqual(placeAt(undefined, empty), { name: 'dropped pin', address: null, ...empty });
  assert.ok(Math.abs(distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }) - 111195) < 100);
});

test('streets, transit stops and districts never capture a dropped pin', () => {
  const sf = { city: 'San Francisco', state: 'California', country: 'United States' };
  const road = track({ ...sf, name: '17th Street', osm_key: 'highway', type: 'street' }, [-122.4222591, 37.7632715]);
  const busStop = track(
    { ...sf, name: '16th Street & Mission Street', osm_key: 'highway', type: 'house', street: '16th Street' },
    [-122.4194, 37.76504]
  );
  const district = track({ ...sf, name: 'Mission District', osm_key: 'place', type: 'district' }, [-122.4195, 37.7651]);
  const bank = track(
    { ...sf, name: 'U.S. Bank', osm_key: 'amenity', type: 'house', street: 'Mission Street' },
    [-122.41945, 37.76512]
  );
  const tap = { lat: 37.7631, lng: -122.4222 };
  assert.ok(distanceMeters(tap, { lat: 37.7632715, lng: -122.4222591 }) < 35);

  // Only a street is close: the pin stays where it was dropped and is named by that street.
  assert.deepEqual(placeAt({ features: [road] }, tap), {
    name: '17th Street',
    address: 'San Francisco, California, United States',
    ...tap,
  });

  // A bus stop and a district are nearer than the bank, but only the bank is somewhere to be.
  const onMission = { lat: 37.765, lng: -122.4194 };
  assert.deepEqual(placeAt({ features: [busStop, district, bank] }, onMission), {
    name: 'U.S. Bank',
    address: 'Mission Street, San Francisco, California, United States',
    lat: 37.76512,
    lng: -122.41945,
  });
});

test('a dropped pin is named by the nearest street, falling back to the area', () => {
  const sf = { city: 'San Francisco', state: 'California', country: 'United States' };
  const meadow = track({ ...sf, name: 'Hellman Hollow', osm_key: 'landuse', type: 'other' }, [-122.4862, 37.7699]);
  const station = track(
    { ...sf, name: 'Body Curl', osm_key: 'leisure', type: 'house', street: 'John F Kennedy Drive' },
    [-122.4864, 37.7701]
  );
  const tap = { lat: 37.7694, lng: -122.4862 };
  assert.ok(distanceMeters(tap, { lat: 37.7699, lng: -122.4862 }) > 35);

  assert.deepEqual(placeAt({ features: [meadow, station] }, tap), {
    name: 'John F Kennedy Drive',
    address: 'San Francisco, California, United States',
    ...tap,
  });
  assert.deepEqual(placeAt({ features: [meadow] }, tap), {
    name: 'San Francisco',
    address: 'California, United States',
    ...tap,
  });
});

test('older posts with only a place name still describe a place, without a pin', () => {
  assert.equal(placeOfPost({ location_name: null, location_lat: 1, location_lng: 2 }), null);
  const legacy = placeOfPost({ location_name: 'Home' });
  assert.deepEqual(legacy, { name: 'Home', address: null, lat: null, lng: null });
  assert.equal(isPinned(legacy), false);
  assert.equal(placeOfPost({ location_name: 'Half', location_lat: 5, location_lng: null }).lat, null);
  const pinned = placeOfPost({ location_name: 'Joe', location_address: 'NYC', location_lat: 40.7, location_lng: -74 });
  assert.deepEqual(pinned, { name: 'Joe', address: 'NYC', lat: 40.7, lng: -74 });
  assert.equal(isPinned(pinned), true);
});

test('map links target the native maps app, with a web fallback', () => {
  const pinned = { name: "Joe's (Original) Pizza", address: null, lat: 40.73061, lng: -74.00209 };
  const label = "Joe's%20%28Original%29%20Pizza";
  const web = 'https://www.google.com/maps/search/?api=1&query=40.730610,-74.002090';
  assert.deepEqual(mapLinks(pinned, 'ios'), [`https://maps.apple.com/?ll=40.730610,-74.002090&q=${label}`]);
  assert.deepEqual(mapLinks(pinned, 'android'), [`geo:40.730610,-74.002090?q=40.730610,-74.002090(${label})`, web]);
  assert.deepEqual(mapLinks(pinned, 'web'), [web]);

  const legacy = { name: 'Joe & Sons', address: null, lat: null, lng: null };
  assert.deepEqual(mapLinks(legacy, 'ios'), ['https://maps.apple.com/?q=Joe%20%26%20Sons']);
  assert.deepEqual(mapLinks(legacy, 'android'), [
    'geo:0,0?q=Joe%20%26%20Sons',
    'https://www.google.com/maps/search/?api=1&query=Joe%20%26%20Sons',
  ]);
});

test('geocoder languages are limited to the ones it supports', () => {
  assert.equal(photonLanguage('en-US'), 'en');
  assert.equal(photonLanguage('de-AT'), 'de');
  assert.equal(photonLanguage('FR'), 'fr');
  assert.equal(photonLanguage('ja_JP'), 'en');
  assert.equal(photonLanguage(undefined), 'en');
});

test('the keyboard reveal scrolls just enough to show the target', () => {
  const viewport = { top: 0, bottom: 600 };
  assert.equal(revealDelta({ top: 100, bottom: 200 }, viewport), 0);
  assert.equal(revealDelta({ top: 500, bottom: 620 }, viewport), 36);
  assert.equal(revealDelta({ top: -40, bottom: 40 }, viewport), -56);
  assert.equal(revealDelta({ top: 300, bottom: 1000 }, viewport), 284);
  assert.equal(revealDelta({ top: 500, bottom: 584.4 }, viewport), 0);
  assert.equal(revealDelta({ top: 520, bottom: 620 }, viewport, 0), 20);
});

test('a saved song link looks up its preview by track id in its own storefront', () => {
  assert.equal(
    previewLookupUrl('https://music.apple.com/gb/album/test-album/123?i=456'),
    'https://itunes.apple.com/lookup?id=456&country=GB'
  );
  assert.equal(
    previewLookupUrl('https://music.apple.com/us/song/test-song/789'),
    'https://itunes.apple.com/lookup?id=789&country=US'
  );
  assert.equal(previewLookupUrl('https://music.apple.com/us/album/test-album/123'), null);
  assert.equal(previewLookupUrl('https://example.com/us/song/test-song/789'), null);
  assert.equal(previewLookupUrl(null), null);
});

test('only https previews hosted by Apple are played', () => {
  const clip = 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a';
  assert.equal(parsePreviewUrl({ results: [{ previewUrl: clip }] }), clip);
  assert.equal(
    parsePreviewUrl({ results: [{ previewUrl: 'http://audio-ssl.itunes.apple.com/a.m4a' }, { previewUrl: clip }] }),
    clip
  );
  assert.equal(parsePreviewUrl({ results: [{ previewUrl: 'https://apple.com.example.net/a.m4a' }] }), null);
  assert.equal(parsePreviewUrl({ results: [{}] }), null);
  assert.equal(parsePreviewUrl(null), null);
});

test('the post filling the screen owns the song, and none does mid-gap', () => {
  const posts = [
    { key: 'a', top: 0, height: 500 },
    { key: 'b', top: 500, height: 500 },
  ];
  assert.equal(mostVisible(posts, 0, 700), 'a');
  assert.equal(mostVisible(posts, 400, 700), 'b');
  assert.equal(mostVisible([{ key: 'tall', top: 0, height: 2000 }], 600, 700), 'tall');
  assert.equal(mostVisible([{ key: 'a', top: 0, height: 500 }], 350, 700), null);
  assert.equal(mostVisible(posts, 0, 0), null);
});

test('a feed card sums up reactions by their most used emojis, leaving out the plate owner', () => {
  const reactions = [
    { emoji: '😋', user_id: 'b' },
    { emoji: '🔥', user_id: 'c' },
    { emoji: '🔥', user_id: 'd' },
    { emoji: '😍', user_id: 'e' },
    { emoji: '👏', user_id: 'f' },
    { emoji: '😂', user_id: 'owner' },
  ];
  assert.deepEqual(reactionSummary(reactions, 'owner'), { count: 5, emojis: ['🔥', '😋', '😍'] });
  assert.deepEqual(reactionSummary(reactions, 'owner', 1), { count: 5, emojis: ['🔥'] });
  assert.deepEqual(reactionSummary([{ emoji: '😂', user_id: 'owner' }], 'owner'), { count: 0, emojis: [] });
});

test('the camera offers the lenses a phone has, labelled like the camera app', () => {
  // iPhone Pro: ultra-wide, wide, a 2x crop and a 5x telephoto.
  assert.deepEqual(zoomStops({ min: 0.5, max: 77.5, lenses: [1, 5] }), [0.5, 1, 2, 5]);
  // A Pixel's back camera reaching its ultra-wide, with no lens list on Android.
  assert.deepEqual(zoomStops({ min: 0.67, max: 20, lenses: [] }), [0.7, 1, 2]);
  // A single wide lens that can't zoom at all shows no buttons' worth of choices.
  assert.deepEqual(zoomStops({ min: 1, max: 1, lenses: [] }), [1]);
  assert.equal(zoomLabel(0.5), '.5');
  assert.equal(zoomLabel(1), '1');
  assert.equal(zoomLabel(1.44), '1.4');
  assert.equal(activeStop(1.4, [0.5, 1, 2, 5]), 1);
  assert.equal(activeStop(0.5, [0.5, 1, 2, 5]), 0.5);
  assert.equal(activeStop(5, [0.5, 1, 2, 5]), 5);
  // Pinching stays within what the camera can do, and stops at 10x even when it could go further.
  assert.equal(clampZoom(0.2, { min: 0.5, max: 77.5, lenses: [] }), 0.5);
  assert.equal(clampZoom(40, { min: 0.5, max: 77.5, lenses: [] }), 10);
});

test('place lookups are remembered for a while, nearby spots share them, and the oldest go first', () => {
  let clock = 0;
  const cache = createPlaceCache({ ttlMs: 100, max: 2, now: () => clock });
  cache.set('a', 1);
  clock = 10;
  cache.set('b', 2);
  cache.set('c', 3);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), 2);
  clock = 115;
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('c'), undefined);

  clock = 105;
  const saved = createPlaceCache({ ttlMs: 100, max: 3, now: () => clock });
  saved.set('new', 'kept');
  saved.load([['old', { at: 0, value: 'expired' }], ['mid', { at: 50, value: 'fresh' }], ['new', { at: 1, value: 'stale copy' }]]);
  assert.deepEqual(saved.entries().map(([key, entry]) => [key, entry.value]), [['mid', 'fresh'], ['new', 'kept']]);

  assert.equal(searchKey(' Pho  Viet ', { lat: 42.63341, lng: -71.31622 }, 'en'), searchKey('pho viet', { lat: 42.63349, lng: -71.31618 }, 'en'));
  assert.notEqual(searchKey('pho', { lat: 42.633, lng: -71.316 }, 'en'), searchKey('pho', { lat: 42.643, lng: -71.316 }, 'en'));
  assert.equal(reverseKey({ lat: 42.633401, lng: -71.316202 }, 'en'), reverseKey({ lat: 42.633404, lng: -71.316199 }, 'en'));
  assert.notEqual(reverseKey({ lat: 42.6334, lng: -71.3162 }, 'en'), reverseKey({ lat: 42.6336, lng: -71.3162 }, 'en'));
});
