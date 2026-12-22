import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  homeRoute,
  inviteFromUrl,
  inviteLink,
  inviteMessage,
  isInviteUrl,
  onPendingInvite,
  setPendingInvite,
  takePendingInvite,
} from '../lib/invite.ts';

test('invite links name a valid foodie, and other app links are left alone', () => {
  assert.equal(inviteFromUrl('goodeats://invite/Josh_1'), 'josh_1');
  assert.equal(inviteFromUrl('/invite/%40josh_1/'), 'josh_1');
  assert.equal(inviteFromUrl('goodeats://invite/jo'), null);
  assert.equal(inviteFromUrl('goodeats://invite/%E0%A4%A'), null);
  assert.equal(isInviteUrl('goodeats://invite'), true);
  assert.equal(inviteFromUrl('goodeats://invite'), null);
  assert.equal(isInviteUrl('goodeats://invites/josh_1'), false);
  assert.equal(isInviteUrl('goodeats://auth-callback#access_token=x'), false);
  assert.equal(isInviteUrl('https://x.supabase.co/functions/v1/invite?u=josh_1'), false);
});

test('the shared link points at the invite function', () => {
  assert.equal(
    inviteLink('https://x.supabase.co/', 'josh_1'),
    'https://x.supabase.co/functions/v1/invite?u=josh_1'
  );
});

test('a pending invite lands sign-in on the circle once, then home is the feed again', () => {
  let heard = 0;
  const stop = onPendingInvite(() => (heard += 1));
  assert.equal(homeRoute(), '/(tabs)');
  setPendingInvite('josh_1');
  assert.equal(heard, 1);
  assert.equal(homeRoute(), '/(tabs)/manage');
  assert.equal(takePendingInvite(), 'josh_1');
  assert.equal(takePendingInvite(), null);
  assert.equal(homeRoute(), '/(tabs)');
  stop();
  setPendingInvite('josh_2');
  assert.equal(heard, 1);
  takePendingInvite();
});

test('the invite message sends new people to the TestFlight beta', () => {
  const message = inviteMessage('josh_1', 'https://x.supabase.co/functions/v1/invite?u=josh_1');
  assert.match(message, /i'm @josh_1/);
  assert.match(message, /https:\/\/x\.supabase\.co\/functions\/v1\/invite\?u=josh_1/);
  assert.match(message, /good eats - for foodies/);
  assert.match(message, /https:\/\/testflight\.apple\.com\/join\/CtNGVHmZ/);
});
