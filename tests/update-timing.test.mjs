import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mayRestart, MIN_AWAY_MS, SETTLED_MS } from '../lib/updateTiming.ts';

const back = { awayMs: MIN_AWAY_MS, backMs: 800, onTabs: true, busy: false };

test('coming back to a main tab restarts into a newer update', () => {
  assert.equal(mayRestart(back), true);
});

test('an update never interrupts what someone is doing', () => {
  assert.equal(mayRestart({ ...back, awayMs: MIN_AWAY_MS - 1 }), false);
  assert.equal(mayRestart({ ...back, backMs: SETTLED_MS + 1 }), false);
  assert.equal(mayRestart({ ...back, onTabs: false }), false);
  assert.equal(mayRestart({ ...back, busy: true }), false);
});

test('opening the app waits for the newest update, but not for long', () => {
  const { updates } = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo;
  assert.equal(updates.checkAutomatically, 'ON_LOAD');
  assert.ok(updates.fallbackToCacheTimeout > 0 && updates.fallbackToCacheTimeout <= 10_000);
});
