/** Thumbs up / down on a review. 0 means no vote. Pure helpers, so they can be unit-tested without React Native. */
export type Vote = 1 | -1 | 0;

export type VoteTally = { ups: number; downs: number; mine: Vote };

export const EMPTY_TALLY: VoteTally = { ups: 0, downs: 0, mine: 0 };

/** Tapping the thumb you already picked takes the vote back; tapping the other one switches to it. */
export function nextVote(current: Vote, tapped: 1 | -1): Vote {
  return current === tapped ? 0 : tapped;
}

/** The tally after your vote changes to `next`, for showing it before the server answers. */
export function applyVote(tally: VoteTally, next: Vote): VoteTally {
  let { ups, downs } = tally;
  if (tally.mine === 1) ups -= 1;
  if (tally.mine === -1) downs -= 1;
  if (next === 1) ups += 1;
  if (next === -1) downs += 1;
  return { ups: Math.max(ups, 0), downs: Math.max(downs, 0), mine: next };
}

/** 0 → "", 999 → "999", 1200 → "1.2k", 15400 → "15k". */
export function countLabel(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1000) return String(Math.floor(n));
  const k = n / 1000;
  return `${k < 10 ? Math.floor(k * 10) / 10 : Math.floor(k)}k`;
}

export function toVote(value: unknown): Vote {
  return value === 1 || value === -1 ? value : 0;
}

/**
 * Collects the keys asked for in the same tick and fetches them together (in chunks of `max`), so a screen of
 * review cards costs one request instead of one per card. Keys the fetch doesn't return resolve to undefined.
 */
export function createBatcher<V>(
  fetchMany: (keys: string[]) => Promise<Map<string, V>>,
  max = 100,
  schedule: (run: () => void) => void = (run) => setTimeout(run, 0)
) {
  let queue = new Map<string, { resolve: (v: V | undefined) => void; reject: (e: unknown) => void }[]>();
  let scheduled = false;

  const flush = () => {
    scheduled = false;
    const batch = queue;
    queue = new Map();
    const keys = [...batch.keys()];
    for (let i = 0; i < keys.length; i += max) {
      const chunk = keys.slice(i, i + max);
      fetchMany(chunk).then(
        (found) => chunk.forEach((key) => batch.get(key)?.forEach((w) => w.resolve(found.get(key)))),
        (err) => chunk.forEach((key) => batch.get(key)?.forEach((w) => w.reject(err)))
      );
    }
  };

  return (key: string): Promise<V | undefined> =>
    new Promise((resolve, reject) => {
      const waiting = queue.get(key);
      if (waiting) waiting.push({ resolve, reject });
      else queue.set(key, [{ resolve, reject }]);
      if (!scheduled) {
        scheduled = true;
        schedule(flush);
      }
    });
}
