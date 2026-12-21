import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { applyVote, createBatcher, EMPTY_TALLY, nextVote, toVote, type Vote, type VoteTally } from '@/lib/votes';

/** Tallies refresh when a card mounts and its copy is older than this. */
const FRESH_MS = 60_000;

type Entry = { tally: VoteTally; fetchedAt: number; pending: number };

// One shared copy per review, so the same review on the recs hub, a spot and a profile shows the same counts.
const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

function emit(id: string) {
  listeners.get(id)?.forEach((listener) => listener());
}

function set(id: string, patch: Partial<Entry>) {
  const current = entries.get(id) ?? { tally: EMPTY_TALLY, fetchedAt: 0, pending: 0 };
  entries.set(id, { ...current, ...patch });
  emit(id);
}

const load = createBatcher<VoteTally>(async (ids) => {
  const { data, error } = await supabase.rpc('review_votes_for', { p_reviews: ids });
  if (error) throw error;
  const found = new Map<string, VoteTally>();
  for (const row of (data ?? []) as { review_id: string; ups: number; downs: number; mine: number | null }[]) {
    found.set(row.review_id, { ups: row.ups ?? 0, downs: row.downs ?? 0, mine: toVote(row.mine) });
  }
  return found;
});

function refresh(id: string) {
  const entry = entries.get(id);
  if (entry && (entry.pending > 0 || Date.now() - entry.fetchedAt < FRESH_MS)) return;
  // Mark it as fetched now so cards mounting in the same moment don't ask again.
  set(id, { fetchedAt: Date.now() });
  load(id).then(
    (tally) => {
      // A tap made while this was in flight wins over the older server copy.
      if ((entries.get(id)?.pending ?? 0) === 0) set(id, { tally: tally ?? EMPTY_TALLY });
    },
    () => set(id, { fetchedAt: 0 })
  );
}

// Saves for one review go out one after another, so quick taps can't land on the server out of order.
const chains = new Map<string, Promise<unknown>>();

function send(id: string, vote: Vote, me: string): Promise<void> {
  const run = (chains.get(id) ?? Promise.resolve()).catch(() => undefined).then(() => save(id, vote, me));
  chains.set(id, run);
  run.finally(() => {
    if (chains.get(id) === run) chains.delete(id);
  }).catch(() => undefined);
  return run;
}

async function save(id: string, vote: Vote, me: string) {
  if (vote === 0) {
    const { error } = await supabase.from('review_votes').delete().eq('review_id', id).eq('user_id', me);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from('review_votes')
    .upsert({ review_id: id, user_id: me, vote }, { onConflict: 'review_id,user_id' });
  if (error) throw error;
}

/**
 * Thumbs up / down counts for one review, and a `vote` that updates them at once and saves in the background
 * (rolling back if the save fails). Pass `me` = null to only read the counts.
 */
export function useReviewVotes(reviewId: string, me: string | null) {
  const subscribe = useCallback(
    (listener: () => void) => {
      let set = listeners.get(reviewId);
      if (!set) listeners.set(reviewId, (set = new Set()));
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    [reviewId]
  );
  const tally = useSyncExternalStore(
    subscribe,
    () => entries.get(reviewId)?.tally ?? EMPTY_TALLY,
    () => EMPTY_TALLY
  );

  useEffect(() => {
    refresh(reviewId);
  }, [reviewId]);

  const vote = useCallback(
    async (tapped: 1 | -1) => {
      if (!me) return;
      const before = entries.get(reviewId)?.tally ?? EMPTY_TALLY;
      const next = nextVote(before.mine, tapped);
      const entry = entries.get(reviewId);
      set(reviewId, { tally: applyVote(before, next), pending: (entry?.pending ?? 0) + 1 });
      try {
        await send(reviewId, next, me);
        set(reviewId, { pending: Math.max((entries.get(reviewId)?.pending ?? 1) - 1, 0) });
      } catch (err) {
        const now = entries.get(reviewId);
        // Undo only this tap: put my previous vote back on whatever the counts are now.
        set(reviewId, {
          tally: applyVote(now?.tally ?? EMPTY_TALLY, before.mine),
          pending: Math.max((now?.pending ?? 1) - 1, 0),
        });
        throw err;
      }
    },
    [reviewId, me]
  );

  return { tally, vote };
}
