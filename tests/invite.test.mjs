import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DOWNLOAD_PAGE,
  cleanUsername,
  homeRoute,
  inviteLink,
  inviteFromText,
  inviteFromUrl,
  inviteMessage,
  isInviteUrl,
  keepInvitesWith,
  onPendingInvite,
  peekPendingInvite,
  readSavedInvite,
  restorePendingInvite,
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
      'https://hourzn.github.io/good-eats-policy/get/#josh_1\n' +
      'then add me: @josh_1'
  );
});

test('the invite link says who sent it after the #, where the web host never sees it', () => {
  assert.equal(inviteLink('Josh_1'), `${DOWNLOAD_PAGE}#josh_1`);
  assert.equal(inviteLink('@josh_1'), `${DOWNLOAD_PAGE}#josh_1`);
  assert.equal(new URL(inviteLink('josh_1')).search, '');
  for (const bad of [null, undefined, '', 'jo', 'josh 1', 'josh/../x', '<script>']) {
    assert.equal(inviteLink(bad), DOWNLOAD_PAGE);
  }
  assert.equal(inviteMessage(null).split('\n')[1], DOWNLOAD_PAGE);
});

test('a typed username is tidied, and anything that could not be one is refused', () => {
  assert.equal(cleanUsername('  @Maya_2 '), 'maya_2');
  assert.equal(cleanUsername('ma'), null);
  assert.equal(cleanUsername('maya!'), null);
  assert.equal(cleanUsername('a'.repeat(25)), null);
});

test('an opened invite is kept while it waits, and let go once it is used', () => {
  const kept = [];
  keepInvitesWith({ save: (username) => kept.push(username), clear: () => kept.push(null) });
  setPendingInvite('maya');
  assert.equal(peekPendingInvite(), 'maya');
  assert.equal(peekPendingInvite(), 'maya');
  assert.equal(takePendingInvite(), 'maya');
  assert.equal(takePendingInvite(), null);
  assert.deepEqual(kept, ['maya', null]);
  keepInvitesWith(null);
});

test('an invite saved on an earlier run comes back, unless a newer one was opened first', () => {
  let heard = 0;
  const stop = onPendingInvite(() => (heard += 1));
  restorePendingInvite('maya');
  assert.equal(heard, 1);
  assert.equal(homeRoute(), '/(tabs)/manage');
  assert.equal(takePendingInvite(), 'maya');
  setPendingInvite('theo');
  restorePendingInvite('maya');
  assert.equal(takePendingInvite(), 'theo');
  stop();
});

test('a saved invite is only trusted while it is fresh and well formed', () => {
  const now = Date.UTC(2026, 11, 24);
  const day = 24 * 60 * 60 * 1000;
  const saved = (username, at) => JSON.stringify({ username, at });
  assert.equal(readSavedInvite(saved('maya', now - day), now), 'maya');
  assert.equal(readSavedInvite(saved('maya', now - 8 * day), now), null);
  assert.equal(readSavedInvite(saved('maya', now + 30 * day), now), null);
  assert.equal(readSavedInvite(saved('ma ya', now), now), null);
  for (const raw of [null, '', 'maya', 'null', '{}', '[]', saved(7, now), JSON.stringify({ username: 'maya' })]) {
    assert.equal(readSavedInvite(raw, now), null);
  }
});

test('an invite is found in copied text, whether it is the link, the app link or the whole message', () => {
  assert.equal(inviteFromText(`${DOWNLOAD_PAGE}#Maya_2`), 'maya_2');
  assert.equal(inviteFromText(`${DOWNLOAD_PAGE}android/#maya_2`), 'maya_2');
  assert.equal(inviteFromText('goodeats://invite/maya_2'), 'maya_2');
  assert.equal(inviteFromText(inviteMessage('josh_1')), 'josh_1');
  assert.equal(inviteFromText(inviteLink('josh_1')), 'josh_1');
});

test('other copied text is never taken for an invite', () => {
  assert.equal(inviteFromText(null), null);
  assert.equal(inviteFromText(''), null);
  assert.equal(inviteFromText('maya_2'), null);
  assert.equal(inviteFromText(DOWNLOAD_PAGE), null);
  assert.equal(inviteFromText(`${DOWNLOAD_PAGE}#ab`), null);
  assert.equal(inviteFromText(`${DOWNLOAD_PAGE}#${'a'.repeat(25)}`), null);
  assert.equal(inviteFromText('https://example.com/good-eats-policy/get/#maya_2'), null);
  assert.equal(inviteFromText('my password is hunter2 https://bank.example/#maya_2'), null);
  assert.equal(inviteFromText(`${DOWNLOAD_PAGE}#maya_2`.padEnd(2001, ' ')), null);
});
