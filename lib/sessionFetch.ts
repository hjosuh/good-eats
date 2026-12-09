type Fetch = typeof fetch;

/** Thrown instead of sending a signed-in user's request with only the anon key. */
export class SessionUnavailableError extends Error {
  constructor(signedOut: boolean) {
    super(
      signedOut
        ? 'sign in again to keep going.'
        : "can't reach good eats right now. check your connection and try again."
    );
    // postgrest shows errors as `${name}: ${message}`.
    this.name = signedOut ? 'signed out' : 'offline';
  }
}

type Options = {
  fetch: Fetch;
  anonKey: string;
  isSignedIn: () => boolean;
  /** Resolves to a fresh user access token, or null when the session can't be recovered. */
  recoverToken: () => Promise<string | null>;
  /** After a failed recovery, requests fail fast for this long instead of asking auth again. */
  retryAfterMs?: number;
  now?: () => number;
};

/**
 * supabase-js falls back to the anon key whenever auth-js has no session to give it — including
 * for 60s after a single token refresh fails on a flaky network, which doesn't sign the user out.
 * The app still looks signed in, but uploads and inserts fail RLS and reads come back empty.
 * This wraps the client's fetch so a signed-in user's request is never sent anonymously.
 */
export function sessionGuardedFetch({
  fetch,
  anonKey,
  isSignedIn,
  recoverToken,
  retryAfterMs = 10_000,
  now = Date.now,
}: Options): Fetch {
  let recovering: Promise<string | null> | null = null;
  let failedAt = -Infinity;

  const recover = () => {
    if (now() - failedAt < retryAfterMs) return Promise.resolve(null);
    recovering ??= recoverToken()
      .catch(() => null)
      .then((token) => {
        if (!token) failedAt = now();
        return token;
      })
      .finally(() => {
        recovering = null;
      });
    return recovering;
  };

  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers);
    const bearer = headers.get('Authorization');
    const anonymous = !bearer || bearer === `Bearer ${anonKey}`;
    if (!anonymous || new URL(url).pathname.startsWith('/auth/v1/') || !isSignedIn()) {
      return fetch(input, init);
    }
    const token = await recover();
    if (!token) throw new SessionUnavailableError(!isSignedIn());
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };
}
