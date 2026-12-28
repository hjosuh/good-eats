import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { invitePage, readInvite, readSender } from '../invite-page/page.ts';
import { WIDTH, cardSvg, labelSize } from '../supabase/functions/invite-card/card.ts';
import { png } from '../supabase/functions/invite-card/png.ts';

const ID = 'a0000000-0000-4000-8000-000000000001';
const PHOTO = `${ID}/66666666-6666-4666-8666-666666666666`;
const page = (sender) => invitePage(sender, '0a1b2c3d4e5f', 'https://good-eats.expo.app', 'https://x.supabase.co');

test('an invite address is a username and a code', () => {
  assert.deepEqual(readInvite('Josh_1-0a1b2c3d4e5f'), { username: 'josh_1', code: '0a1b2c3d4e5f' });
  for (const bad of ['', 'josh_1', 'josh_1-', 'josh_1-xyz', '0a1b2c3d4e5f', 'a-b-0a1b2c3d4e5f', '<b>-0a1b2c3d4e5f']) {
    assert.equal(readInvite(bad), null);
  }
});

test('only a real username and photo path reach the page', () => {
  assert.equal(readSender(undefined), null);
  assert.equal(readSender({ username: '"><script>' }), null);
  assert.deepEqual(readSender({ username: 'josh', avatar_url: '"onerror=' }), { username: 'josh', avatar_url: null });
});

test('the preview tags name the sender and point at their own picture', () => {
  const html = page({ username: 'josh', avatar_url: `${PHOTO}-pop.jpg` });
  assert.match(html, /og:title" content="josh invited you"/);
  assert.match(html, /og:image" content="https:\/\/x\.supabase\.co\/functions\/v1\/invite-card\?i=0a1b2c3d4e5f&amp;p=66666666"/);
  assert.match(html, /-pop\.webp"/);
  assert.match(html, /https:\/\/apps\.apple\.com\/app\/id6843276422/);
  assert.match(html, /get\/android\/#josh/);
  assert.match(html, /goodeats:\/\/invite\/josh/);
  assert.match(page({ username: 'josh', avatar_url: null }), /class="face none">j</);
});

test('the longest and widest username still fits the card', () => {
  for (const name of ['sam', 'w'.repeat(24), 'm'.repeat(24), 'maximilian_the_great_24']) {
    const { font, width } = labelSize(name);
    assert.ok(width <= WIDTH - 100 && font >= 36, `${name}: ${font} ${width}`);
  }
  assert.match(cardSvg('josh', null), />josh<\/text>/);
  assert.throws(() => cardSvg('<b>', null));
});

test('pixels survive the trip through a PNG', () => {
  const file = Buffer.from(png(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]), 1, 2));
  assert.equal(file.readUInt32BE(16), 1);
  assert.equal(file.readUInt32BE(20), 2);
  const at = file.indexOf('IDAT');
  const data = inflateSync(file.subarray(at + 4, at + 4 + file.readUInt32BE(at - 4)));
  assert.deepEqual([...data], [0, 1, 2, 3, 4, 0, 5, 6, 7, 8]);
});
