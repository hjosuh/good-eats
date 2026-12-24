import assert from 'node:assert/strict';
import test from 'node:test';
import { homeRoute, setPendingInvite, setWelcoming, takePendingInvite } from '../lib/invite.ts';
import { msUntilTomorrow } from '../lib/meals.ts';
import { boxAround, closestSpots, distanceMeters } from '../lib/places.ts';
import { readSavedSession, sessionStorageKey } from '../lib/savedSession.ts';

test('the stored session is found where supabase-js keeps it, and survives an expired token', () => {
  assert.equal(sessionStorageKey('https://abcd1234.supabase.co'), 'sb-abcd1234-auth-token');
  assert.equal(sessionStorageKey(''), null);
  const expired = { access_token: 'a', refresh_token: 'r', expires_at: 1, user: { id: 'me' } };
  assert.equal(readSavedSession(JSON.stringify(expired))?.user.id, 'me');
  for (const raw of [null, '', 'nope', 'null', '{}', JSON.stringify({ ...expired, refresh_token: '' })]) {
    assert.equal(readSavedSession(raw), null);
  }
});

test('counts down to the next calendar day', () => {
  assert.equal(msUntilTomorrow(new Date(2026, 11, 23, 23, 59, 30)), 30_000);
  assert.equal(msUntilTomorrow(new Date(2026, 11, 31, 12)), 12 * 3600_000);
});

test('someone new finds friends first, then goes where they were headed', () => {
  setPendingInvite('ana');
  setWelcoming('photo');
  assert.equal(homeRoute(), '/profile-photo?welcome=1');
  setWelcoming('friends');
  assert.equal(homeRoute(), '/find-friends?welcome=1');
  setWelcoming(null);
  assert.equal(homeRoute(), '/(tabs)/manage');
  takePendingInvite();
  assert.equal(homeRoute(), '/(tabs)');
});

test('nearby suggestions are the closest few within reach', () => {
  const here = { lat: 40.73, lng: -74 };
  const at = (name, meters) => ({ name, lat: here.lat + meters / 111_320, lng: here.lng });
  const spots = [at('far', 900), at('second', 120), at('first', 20), at('third', 300)];
  assert.deepEqual(closestSpots(spots, here, 2, 350).map((s) => s.name), ['first', 'second']);
  assert.equal(closestSpots(spots, here, 9, 350).length, 3);
  const box = boxAround(here, 350);
  for (const edge of [{ lat: box.north, lng: here.lng }, { lat: here.lat, lng: box.east }]) {
    assert.ok(Math.abs(distanceMeters(here, edge) - 350) < 3);
  }
});
