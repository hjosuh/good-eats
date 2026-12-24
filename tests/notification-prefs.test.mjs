import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_PREFS, NOTIFICATION_KINDS, PREF_COLUMNS, prefsSummary, readPrefs } from '../lib/notificationPrefs.ts';

test('a missing or odd settings row leaves every notification on', () => {
  assert.deepEqual(readPrefs(null), DEFAULT_PREFS);
  assert.deepEqual(readPrefs(undefined), DEFAULT_PREFS);
  assert.deepEqual(readPrefs('nope'), DEFAULT_PREFS);
  assert.deepEqual(readPrefs({ posts: null, nudges: 0, responses: 'no' }), DEFAULT_PREFS);
});

test('only an explicit false turns a notification off', () => {
  assert.deepEqual(readPrefs({ user_id: 'x', posts: false, nudges: true, responses: false }), {
    posts: false,
    nudges: true,
    responses: false,
    recs: true,
    circle: true,
    plans: true,
    reviews: true,
    digest: true,
  });
});

test('every notification kind has a lower case label and a default', () => {
  assert.deepEqual(NOTIFICATION_KINDS.map((k) => k.kind).sort(), Object.keys(DEFAULT_PREFS).sort());
  for (const { label, detail } of NOTIFICATION_KINDS) {
    assert.equal(label, label.toLowerCase());
    assert.equal(detail, detail.toLowerCase());
  }
});

test('the settings row summarizes how many notifications are on', () => {
  assert.equal(prefsSummary(DEFAULT_PREFS), 'all on');
  const off = Object.fromEntries(Object.keys(DEFAULT_PREFS).map((k) => [k, false]));
  assert.equal(prefsSummary(off), 'all off');
  assert.equal(prefsSummary({ ...DEFAULT_PREFS, nudges: false }), '7 of 8 on');
  assert.equal(prefsSummary({ ...off, posts: true }), '1 of 8 on');
});

test('every switch is loaded back, so none shows as on after it was turned off', () => {
  assert.deepEqual(PREF_COLUMNS.split(', ').sort(), Object.keys(DEFAULT_PREFS).sort());
});
