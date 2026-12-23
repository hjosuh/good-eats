import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAge, verdictFor } from '../lib/ageCheck.ts';

function source({ eligible = true, access = 'SHARED', range = { lowerBound: 18, upperBound: null } } = {}) {
  const calls = [];
  const answer = (name, value) => async () => {
    calls.push(name);
    if (value instanceof Error) throw value;
    return value;
  };
  return {
    calls,
    isEligibleForAgeFeaturesAsync: answer('eligible', eligible),
    requestAgeSignalsAccessAsync: answer('access', access),
    requestAgeRangeAsync: answer('range', range),
  };
}

test('only an age range wholly under 13 is too young', () => {
  assert.equal(verdictFor({ lowerBound: 0, upperBound: 12 }), 'too_young');
  assert.equal(verdictFor({ lowerBound: null, upperBound: 13 }), 'too_young');
  assert.equal(verdictFor({ lowerBound: 13, upperBound: 15 }), 'allowed');
  assert.equal(verdictFor({ lowerBound: 18, upperBound: null }), 'allowed');
  assert.equal(verdictFor({ lowerBound: null, upperBound: null }), 'unknown');
  assert.equal(verdictFor({ lowerBound: 0, upperBound: 17 }), 'unknown');
});

test('iPhone: people no age law covers are not asked, and an unclear answer still asks', async () => {
  const outside = source({ eligible: false });
  assert.equal(await checkAge(outside, 'ios'), 'unknown');
  assert.deepEqual(outside.calls, ['eligible']);
  assert.equal(await checkAge(source({ eligible: null }), 'ios'), 'allowed');
  assert.equal(await checkAge(source({ eligible: new Error('no'), range: { lowerBound: 0, upperBound: 12 } }), 'ios'), 'too_young');
});

test('Android: the age is read only once it is shared', async () => {
  const no = source({ access: 'NOT_SHARED' });
  assert.equal(await checkAge(no, 'android'), 'unknown');
  assert.deepEqual(no.calls, ['access']);
  assert.equal(await checkAge(source({ range: { lowerBound: 0, upperBound: 12 } }), 'android'), 'too_young');
});

test('declining or a failure never locks anyone out', async () => {
  assert.equal(await checkAge(source({ range: new Error('declined') }), 'ios'), 'unknown');
  assert.equal(await checkAge(source({ access: new Error('play store') }), 'android'), 'unknown');
  assert.equal(await checkAge(source(), 'web'), 'unknown');
});
