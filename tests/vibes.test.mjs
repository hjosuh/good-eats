import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isVibe, MAX_VIBES, toggleVibe, vibeLabel, VIBES } from '../lib/vibes.ts';

test('vibes toggle on and off, up to five', () => {
  assert.deepEqual(toggleVibe([], 'cozy'), ['cozy']);
  assert.deepEqual(toggleVibe(['cozy'], 'cozy'), []);
  const five = VIBES.slice(0, MAX_VIBES).map((v) => v.value);
  assert.deepEqual(toggleVibe(five, 'kosher'), five);
  assert.equal(vibeLabel('date_night'), '🕯️ date night');
  assert.equal(vibeLabel('nightclub'), null);
  assert.equal(isVibe('vegan'), true);
});

test('the app and the database agree on the vibes', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261222080000_helpful_reviews_vibes_dishes_digests.sql', import.meta.url), 'utf8');
  const allowed = /vibes <@ array\[([^\]]+)\]/.exec(sql)[1].match(/'([a-z_]+)'/g).map((s) => s.slice(1, -1)).sort();
  assert.deepEqual(VIBES.map((v) => v.value).sort(), allowed);
});
