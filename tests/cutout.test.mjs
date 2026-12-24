import assert from 'node:assert/strict';
import { test } from 'node:test';
import { popPath } from '../lib/avatarPaths.ts';
import { cutoutPage, readCutoutReply } from '../lib/cutoutPage.ts';

test('only a pop-out photo has a transparent picture beside it', () => {
  assert.equal(popPath('u/1b-pop.jpg'), 'u/1b-pop.webp');
  assert.equal(popPath('u/1b.jpg'), null);
  assert.equal(popPath(null), null);
});

test('the cutout page is valid code', () => {
  const code = /<script type="module">([\s\S]*)<\/script>/.exec(cutoutPage())?.[1];
  assert.ok(code);
  assert.doesNotThrow(() => new Function(code.replace(/await import\(/g, 'await load_(')));
});

test('messages that are not from the cutout page are ignored', () => {
  assert.deepEqual(readCutoutReply('{"type":"ready"}'), { type: 'ready' });
  assert.deepEqual(readCutoutReply('{"type":"live","view":"good"}'), { type: 'live', view: 'good' });
  assert.equal(readCutoutReply('{"type":"other"}'), null);
  assert.equal(readCutoutReply('nope'), null);
  assert.equal(readCutoutReply({ type: 'ready' }), null);
});
