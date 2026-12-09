import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SessionUnavailableError, sessionGuardedFetch } from '../lib/sessionFetch.ts';

const ANON = 'anon-key';
const UPLOAD = 'https://x.supabase.co/storage/v1/object/food-posts/u/2026-12-09/p-food.jpg';
const anonInit = { method: 'POST', headers: new Headers({ Authorization: `Bearer ${ANON}`, apikey: ANON }) };

function setup({ recover = async () => 'user-token' } = {}) {
  const state = { signedIn: true, time: 0, recoveries: 0, sent: [] };
  const guarded = sessionGuardedFetch({
    fetch: async (input, init) => {
      state.sent.push({ url: String(input), auth: new Headers(init?.headers).get('Authorization') });
      return new Response('{}');
    },
    anonKey: ANON,
    isSignedIn: () => state.signedIn,
    recoverToken: async () => {
      state.recoveries += 1;
      return recover(state);
    },
    now: () => state.time,
  });
  return { guarded, state };
}

test('a signed-in request that lost its session goes out with the recovered user token', async () => {
  const { guarded, state } = setup();
  await guarded(UPLOAD, anonInit);
  assert.deepEqual(state.sent, [{ url: UPLOAD, auth: 'Bearer user-token' }]);
});

test('an unrecoverable session fails the request instead of sending it anonymously', async () => {
  const offline = setup({ recover: async () => null });
  await assert.rejects(offline.guarded(UPLOAD, anonInit), (err) => {
    assert.ok(err instanceof SessionUnavailableError);
    assert.equal(err.name, 'offline');
    return true;
  });
  assert.equal(offline.state.sent.length, 0);

  const revoked = setup({
    recover: async (state) => {
      state.signedIn = false;
      return null;
    },
  });
  await assert.rejects(revoked.guarded(UPLOAD, anonInit), { name: 'signed out' });
  assert.equal(revoked.state.sent.length, 0);
});

test('auth calls, signed-out requests and user-token requests pass through untouched', async () => {
  const { guarded, state } = setup();
  await guarded('https://x.supabase.co/auth/v1/token?grant_type=refresh_token', anonInit);
  await guarded(UPLOAD, { headers: { Authorization: 'Bearer someone' } });
  state.signedIn = false;
  await guarded('https://x.supabase.co/rest/v1/profiles', anonInit);
  assert.equal(state.recoveries, 0);
  assert.deepEqual(
    state.sent.map((s) => s.auth),
    [`Bearer ${ANON}`, 'Bearer someone', `Bearer ${ANON}`]
  );
});

test('concurrent requests share one recovery, and a failed one is not retried straight away', async () => {
  const { guarded, state } = setup({ recover: async () => null });
  await Promise.allSettled([guarded(UPLOAD, anonInit), guarded(UPLOAD, anonInit)]);
  assert.equal(state.recoveries, 1);

  state.time = 5_000;
  await assert.rejects(guarded(UPLOAD, anonInit), SessionUnavailableError);
  assert.equal(state.recoveries, 1);

  state.time = 10_000;
  await assert.rejects(guarded(UPLOAD, anonInit), SessionUnavailableError);
  assert.equal(state.recoveries, 2);
});
