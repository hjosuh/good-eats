import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DOWNLOAD_PAGE,
  homeRoute,
  inviteFromUrl,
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

test('invites carry the link to get the app and who to add, never a server address', () => {
  const message = inviteMessage('josh_1');
  assert.ok(message.includes(DOWNLOAD_PAGE));
  assert.match(message, /add me: @josh_1/);
  assert.doesNotMatch(message, /supabase/);
  assert.doesNotMatch(inviteMessage(null), /@/);
});

test('invites give one link and name no app store, beta or phone, which App Review can reject', () => {
  assert.equal(
    inviteMessage('josh_1'),
    'come eat with me on good eats 🍽️\n' +
      'https://hourzn.github.io/good-eats-policy/get/\n' +
      'then add me: @josh_1'
  );
});
