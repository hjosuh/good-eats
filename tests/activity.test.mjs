import assert from 'node:assert/strict';
import test from 'node:test';
import { activityHref, activitySections, activityText } from '../lib/activityFormat.ts';

test('inbox rows read naturally', () => {
  assert.equal(activityText({ kind: 'reaction', emoji: '😍', body: null, title: null }), 'reacted 😍 to your plate');
  assert.equal(
    activityText({ kind: 'reaction', emoji: '🔥', body: 'with a selfie', title: null }),
    'reacted 🔥 to your plate with a selfie'
  );
  assert.equal(activityText({ kind: 'comment', body: '  so\n good ', title: null, emoji: null }), 'commented: “so good”');
  assert.equal(activityText({ kind: 'rec', title: 'Cobblestones', body: null, emoji: null }), 'sent you a rec: cobblestones');
  assert.equal(activityText({ kind: 'list', title: 'Date Night', emoji: '🌙', body: null }), 'shared a list with you: 🌙 date night');
  assert.equal(
    activityText({ kind: 'nudge', body: 'water', title: null, emoji: null }, [{ kind: 'water', emoji: '💧', label: 'drink some water' }]),
    'nudged you: drink some water 💧'
  );
});

test('long comments are trimmed', () => {
  const text = activityText({ kind: 'mention', body: 'x'.repeat(200), title: null, emoji: null });
  assert.ok(text.endsWith('…”'));
  assert.ok(text.length < 110);
});

test('each row opens the right screen', () => {
  const base = { actor_id: 'u1', post_id: null, place_id: null, list_id: null };
  assert.equal(activityHref({ ...base, kind: 'comment', post_id: 'p1' }), '/post/p1');
  assert.equal(activityHref({ ...base, kind: 'rec', place_id: 's1' }), '/place/s1');
  assert.equal(activityHref({ ...base, kind: 'list', list_id: 'l1' }), '/list/l1');
  assert.equal(activityHref({ ...base, kind: 'request' }), '/foodie/u1');
  assert.equal(activityHref({ ...base, kind: 'nudge' }), '/capture');
});

test('rows are grouped by when they happened', () => {
  const now = new Date(2026, 11, 15, 20, 0);
  const at = (days, hour = 12) => new Date(2026, 11, 15 - days, hour).toISOString();
  const sections = activitySections([{ created_at: at(0) }, { created_at: at(0, 1) }, { created_at: at(1) }, { created_at: at(3) }, { created_at: at(20) }], now);
  assert.deepEqual(sections.map((s) => [s.title, s.items.length]), [['today', 2], ['yesterday', 1], ['this week', 1], ['earlier', 1]]);
});
