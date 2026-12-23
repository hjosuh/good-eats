import assert from 'node:assert/strict';
import { test } from 'node:test';
import { versionLine } from '../lib/appVersion.ts';

test('the settings line says when the running update was published', () => {
  const line = versionLine('1.0.0', new Date(2026, 11, 23, 15, 8), 'en-US').replace(/\s/g, ' ');
  assert.equal(line, 'good eats 1.0.0 · updated dec 23, 3:08 pm');
});

test('without an update date it is just the version', () => {
  assert.equal(versionLine('1.0.0', null), 'good eats 1.0.0');
  assert.equal(versionLine('1.0.0', new Date(NaN)), 'good eats 1.0.0');
  assert.equal(versionLine(undefined, undefined), 'good eats');
});
