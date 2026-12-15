import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_PREFS, NOTIFICATION_KINDS, prefsSummary, readPrefs } from '../lib/notificationPrefs.ts';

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
  assert.equal(prefsSummary({ posts: false, nudges: false, responses: false, recs: false, circle: false }), 'all off');
  assert.equal(prefsSummary({ ...DEFAULT_PREFS, nudges: false }), '4 of 5 on');
  assert.equal(prefsSummary({ posts: true, nudges: false, responses: false, recs: false, circle: false }), '1 of 5 on');
});
