import test from 'node:test';
import assert from 'node:assert/strict';
import { completeMention, mentionMatches, mentionParts, mentionQuery } from '../lib/mentions.ts';

test('mentionParts splits handles out of a comment', () => {
  assert.deepEqual(mentionParts('@maya you have to try this, @Ben_2!'), [
    { text: '@maya', handle: 'maya' },
    { text: ' you have to try this, ' },
    { text: '@Ben_2', handle: 'ben_2' },
    { text: '!' },
  ]);
});

test('mentionParts leaves emails, short handles and plain text alone', () => {
  assert.deepEqual(mentionParts('mail me at a@maya.com'), [{ text: 'mail me at a@maya.com' }]);
  assert.deepEqual(mentionParts('hi @jo'), [{ text: 'hi @jo' }]);
  assert.deepEqual(mentionParts('no handles here'), [{ text: 'no handles here' }]);
  assert.deepEqual(mentionParts(''), []);
});

test('mentionQuery finds the handle being typed at the end', () => {
  assert.deepEqual(mentionQuery('nice @Ma'), { start: 5, query: 'ma' });
  assert.deepEqual(mentionQuery('@'), { start: 0, query: '' });
  assert.equal(mentionQuery('nice @maya '), null);
  assert.equal(mentionQuery('email@ma'), null);
});

test('completeMention swaps the partial handle for the full one', () => {
  assert.equal(completeMention('nice @ma', 5, 'maya'), 'nice @maya ');
  assert.equal(completeMention('@', 0, 'ben'), '@ben ');
});

test('mentionMatches ranks handle prefixes first and skips placeholders and repeats', () => {
  const people = [
    { username: 'samaya', display_name: 'Sam' },
    { username: 'maya', display_name: 'Maya Lin' },
    { username: 'ben', display_name: 'Ben Mason' },
    { username: 'eater_123456789abc', display_name: 'Ma' },
    { username: 'maya', display_name: 'Maya Lin' },
  ];
  assert.deepEqual(mentionMatches(people, 'ma').map((p) => p.username), ['maya', 'ben', 'samaya']);
  assert.deepEqual(mentionMatches(people, '').map((p) => p.username), ['ben', 'maya', 'samaya']);
  assert.deepEqual(mentionMatches(people, 'zz'), []);
});
