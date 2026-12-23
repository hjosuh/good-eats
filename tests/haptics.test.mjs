import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CELEBRATE, KNOCK, playBeats } from '../lib/hapticPatterns.ts';

test('beats land in order at their times, and stop when cancelled', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const felt = [];
  playBeats(CELEBRATE, (touch) => felt.push(touch));
  assert.deepEqual(felt, ['soft']);
  t.mock.timers.tick(140);
  assert.deepEqual(felt, ['soft', 'tick', 'pop']);
  t.mock.timers.tick(1000);
  assert.deepEqual(felt, ['soft', 'tick', 'pop', 'success']);

  const knocks = [];
  playBeats(KNOCK, (touch) => knocks.push(touch))();
  t.mock.timers.tick(1000);
  assert.deepEqual(knocks, ['tap']);
});
