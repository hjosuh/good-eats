/**
 * Whether a failed request is worth trying again later: no connection, a timeout, or the server having a bad
 * moment. Anything the server refused on purpose (permissions, a bad value, a duplicate) isn't, because it would
 * fail the same way every time.
 */
export function isRetryable(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as {
    name?: unknown;
    message?: unknown;
    status?: unknown;
    code?: unknown;
    originalError?: unknown;
  };
  const name = typeof e.name === 'string' ? e.name : '';
  const message = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  // lib/sessionFetch: signed in, but the session couldn't be refreshed because the network is down.
  if (name === 'offline') return true;
  // storage-js wraps a fetch that never got an answer.
  if (name === 'StorageUnknownError') return true;
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  if (
    /network request failed|failed to fetch|network ?error|the internet connection appears to be offline|timed? ?out|load failed|could not connect/.test(
      message
    )
  ) {
    return true;
  }
  const status = typeof e.status === 'number' ? e.status : Number(e.status);
  if (status === 408 || status === 429 || (status >= 500 && status < 600)) return true;
  return false;
}

/** How long to wait before the next try: 15s, 30s, 1m, 2m, then every 5 minutes. */
export function retryDelayMs(attempts: number): number {
  const steps = [15_000, 30_000, 60_000, 120_000];
  return steps[Math.min(Math.max(attempts, 0), steps.length)] ?? 300_000;
}
