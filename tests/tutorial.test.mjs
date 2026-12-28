import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUTORIAL_STEPS, tutorialSeenKey } from '../lib/tutorial.ts';

test('the tour covers every part of the app once, and ends on the call to action', () => {
  const arts = TUTORIAL_STEPS.map((s) => s.art);
  assert.equal(new Set(arts).size, arts.length);
  assert.deepEqual(arts, ['welcome', 'post', 'unlock', 'react', 'circle', 'rate', 'recs', 'you', 'invite', 'done']);
  for (const step of TUTORIAL_STEPS) {
    assert.ok(step.title && step.body && step.eyebrow, step.art);
    assert.equal(Boolean(step.tryIt), Boolean(step.tried), `${step.art} answers when it is tried`);
    assert.equal(step.title, step.title.toLowerCase(), `${step.art} title stays lowercase like the rest of the app`);
  }
  assert.equal(tutorialSeenKey('u1'), 'goodeats.tutorial.u1');
});
