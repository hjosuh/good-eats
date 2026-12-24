import assert from 'node:assert/strict';
import test from 'node:test';
import { callingCode, phoneCandidates, toE164 } from '../lib/phoneNumbers.ts';

test('the calling code comes from your own number first, then your region', () => {
  assert.equal(callingCode({ ownNumber: '15551234567', region: 'GB' }), '1');
  assert.equal(callingCode({ ownNumber: '447700900123' }), '44');
  assert.equal(callingCode({ region: 'de' }), '49');
  assert.equal(callingCode({ region: 'ZZ' }), null);
});

test('US numbers in every usual format end up the same', () => {
  for (const raw of ['(555) 123-4567', '555.123.4567', '1 555 123 4567', '+1 555-123-4567', '011 1 555 123 4567']) {
    assert.deepEqual(phoneCandidates(raw, '1'), ['15551234567'], raw);
  }
});

test('local numbers drop the trunk 0 and gain the country code', () => {
  assert.deepEqual(phoneCandidates('07700 900123', '44'), ['447700900123']);
  assert.deepEqual(phoneCandidates('+44 7700 900123', '1'), ['447700900123']);
  assert.deepEqual(phoneCandidates('0044 7700 900123', '1'), ['447700900123']);
});

test('junk and short codes are skipped', () => {
  assert.deepEqual(phoneCandidates('911', '1'), []);
  assert.deepEqual(phoneCandidates('call me', '1'), []);
});

test('signing in gives one US number however the phone fills it in', () => {
  for (const raw of ['555 123 4567', '(555) 123-4567', '1 555 123 4567', '+1 (555) 123-4567', '011 1 555 123 4567', '\u202a+1 555 123 4567']) {
    assert.equal(toE164('+1', raw), '+15551234567', raw);
  }
});

test('signing in from other countries drops the trunk 0, except where it is part of the number', () => {
  assert.equal(toE164('+44', '07700 900123'), '+447700900123');
  assert.equal(toE164('+44', '7700 900123'), '+447700900123');
  assert.equal(toE164('+44', '0044 7700 900123'), '+447700900123');
  assert.equal(toE164('+39', '06 1234 5678'), '+390612345678');
  // A full number wins over the country code box.
  assert.equal(toE164('+1', '+44 7700 900123'), '+447700900123');
});

test('signing in needs a whole number and a country code', () => {
  assert.equal(toE164('+1', '555'), null);
  assert.equal(toE164('+', '555 123 4567'), null);
  assert.equal(toE164('+1', '+1 555 123 4567 8901 234'), null);
});
