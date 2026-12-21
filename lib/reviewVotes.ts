import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { applyVote, createBatcher, EMPTY_TALLY, nextVote, toVote, type Vote, type VoteTally } from '@/lib/votes';

/** Tallies refresh when a card mounts and its copy is older than this. */
const FRESH_MS = 60_000;

type Entry = {
  tally: VoteTally;
  /** True once the server's counts (with this viewer's own vote) have arrived; taps wait for it. */
  loaded: boolean;
  fetchedAt: number;
  /** Saves still on their way. While any are, server reads are ignored; once the last one lands, it re-reads. */
  pending: number;
  /** Bumped by every tap, so a read that started before a tap can't overwrite it. */
  version: number;
};

const BLANK: Entry = { tally: EMPTY_TALLY, loaded: false, fetchedAt: 0, pending: 0, version: 0 };

// One shared copy per viewer and review, so the same review on the recs hub, a spot and a profile shows the same
// counts, and a different account on this phone never sees the last one's votes.
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const keyOf = (viewer: string | null, reviewId: string) => `${viewer ?? '-'}:${reviewId}`;

function emit(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

function patch(key: string, change: Partial<Entry>) {
  entries.set(key, { ...(entries.get(key) ?? BLANK), ...change });
  emit(key);
}

// Keys carry the viewer, so results land in that viewer's own cache.
const load = createBatcher<VoteTally>(async (keys) => {
  const ids = keys.map((key) => key.slice(key.indexOf(':') + 1));
  const { data, error } = await supabase.rpc('review_votes_for', { p_reviews: [...new Set(ids)] });
  if (error) throw error;
  const byId = new Map<string, VoteTally>();
  for (const row of (data ?? []) as { review_id: string; ups: number; downs: number; mine: number | null }[]) {
    byId.set(row.review_id, { ups: row.ups ?? 0, downs: row.downs ?? 0, mine: toVote(row.mine) });
  }
  return new Map(keys.map((key, i) => [key, byId.get(ids[i]) ?? EMPTY_TALLY]));
});

function refresh(key: string, force = false) {
  const entry = entries.get(key) ?? BLANK;
  if (entry.pending > 0) return;
  if (!force && entry.fetchedAt && Date.now() - entry.fetchedAt < FRESH_MS) return;
  const version = entry.version;
  // Mark it as fetched now so cards mounting in the same moment don't ask again.
  patch(key, { fetchedAt: Date.now() });
  load(key).then(
    (tally) => {
      const now = entries.get(key) ?? BLANK;
      // A tap made while this was in flight wins over the older server copy; the re-read after it settles.
      if (now.pending === 0 && now.version === version) patch(key, { tally: tally ?? EMPTY_TALLY, loaded: true });
    },
    () => patch(key, { fetchedAt: 0 })
  );
}

// Saves for one review go out one after another, so quick taps can't land on the server out of order.
const chains = new Map<string, Promise<unknown>>();

async function save(reviewId: string, vote: Vote, me: string) {
  if (vote === 0) {
    const { error } = await supabase.from('review_votes').delete().eq('review_id', reviewId).eq('user_id', me);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from('review_votes')
    .upsert({ review_id: reviewId, user_id: me, vote }, { onConflict: 'review_id,user_id' });
  if (error) throw error;
}

/**
 * Thumbs up / down counts for one review, and a `vote` that updates them at once and saves in the background.
 * Taps wait until the counts have loaded. When the last save settles, the counts are re-read from the server, so
 * a failed save (or anyone else's vote meanwhile) can't leave the screen out of step. `onError` hears about failed
 * saves. Pass `me` = null to only read the counts.
 */
export function useReviewVotes(reviewId: string, me: string | null, onError?: (err: unknown) => void) {
  const key = keyOf(me, reviewId);
  const subscribe = useCallback(
    (listener: () => void) => {
      let set = listeners.get(key);
      if (!set) listeners.set(key, (set = new Set()));
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    [key]
  );
  const entry = useSyncExternalStore(
    subscribe,
    () => entries.get(key) ?? BLANK,
    () => BLANK
  );

  useEffect(() => {
    refresh(key);
  }, [key]);

  const vote = useCallback(
    (tapped: 1 | -1) => {
      if (!me) return;
      const before = entries.get(key) ?? BLANK;
      if (!before.loaded) return;
      const next = nextVote(before.tally.mine, tapped);
      patch(key, {
        tally: applyVote(before.tally, next),
        pending: before.pending + 1,
        version: before.version + 1,
      });
      const run = (chains.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => save(reviewId, next, me));
      chains.set(key, run);
      run
        .catch((err) => onError?.(err))
        .finally(() => {
          const pending = Math.max((entries.get(key) ?? BLANK).pending - 1, 0);
          patch(key, { pending });
          if (pending === 0) {
            if (chains.get(key) === run) chains.delete(key);
            refresh(key, true);
          }
        });
    },
    [key, reviewId, me, onError]
  );

  return { tally: entry.tally, loaded: entry.loaded, vote };
}
