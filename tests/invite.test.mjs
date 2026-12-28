import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  APP_STORE_LINK,
  DOWNLOAD_PAGE,
  canInvite,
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
  storeInviteMessage,
  storeInviteText,
  takePendingInvite,
  textMessageUrl,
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
    'i saved you a seat on good eats 🍽️\n' +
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

test('an iPhone invite carries the App Store link last, and who to add in words', () => {
  assert.equal(
    storeInviteMessage('josh_1'),
    'i saved you a seat on good eats 🍽️\nadd me: @josh_1\nhttps://apps.apple.com/app/id6843276422'
  );
  assert.equal(storeInviteText('josh_1').includes('http'), false);
  assert.equal(storeInviteMessage(null), `i saved you a seat on good eats 🍽️\n${APP_STORE_LINK}`);
});

test('who sent an App Store invite is read back from the copied message, with or without its link', () => {
  assert.equal(inviteFromText(storeInviteMessage('josh_1')), 'josh_1');
  assert.equal(inviteFromText(storeInviteText('josh_1')), 'josh_1');
  assert.equal(inviteFromText(storeInviteMessage(null)), null);
  assert.equal(inviteFromText('add me: @josh_1'), null);
  assert.equal(inviteFromText(`good eats add me: @${'a'.repeat(25)}`), null);
});

test('a text to a contact opens with the number tidied and the whole invite written', () => {
  const body = storeInviteMessage('josh_1');
  const url = textMessageUrl('+1 (617) 555-0100', body, true);
  assert.ok(url.startsWith('sms:+16175550100&body='));
  assert.equal(decodeURIComponent(url.split('body=')[1]), body);
  assert.ok(textMessageUrl('617.555.0100', body, false).startsWith('sms:6175550100?body='));
});

test('placeholder usernames are not handed out', () => {
  assert.equal(canInvite('josh_1'), true);
  assert.equal(canInvite('eater_ab12'), false);
  assert.equal(canInvite(null), false);
});
