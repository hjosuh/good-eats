import { useSyncExternalStore } from 'react';
import type { MiniProfile } from '@/lib/recs';
import { supabase } from '@/lib/supabase';

/** Someone waiting for you to answer their foodie request. */
export type FoodieRequest = { id: string; person: MiniProfile };

const NONE: FoodieRequest[] = [];
let requests: FoodieRequest[] = NONE;
let latest = 0;
const listeners = new Set<() => void>();

function publish(next: FoodieRequest[]) {
  requests = next.length ? next : NONE;
  listeners.forEach((fn) => fn());
}

/** Loads who's waiting on you. On a failure the last known list stays. */
export async function refreshRequests(userId: string) {
  const request = ++latest;
  const { data, error } = await supabase
    .from('friendships')
    .select('id, person:profiles!friendships_requester_id_fkey(id, username, display_name, avatar_url)')
    .eq('addressee_id', userId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(50);
  // An answer given while this was in flight is newer than what came back.
  if (error || request !== latest) return;
  publish(((data ?? []) as unknown as FoodieRequest[]).filter((r) => !!r.person));
}

/** Takes a request off the list as it's answered. */
export function dropRequest(id: string) {
  latest += 1;
  publish(requests.filter((r) => r.id !== id));
}

/** Puts one back when answering it failed. */
export function restoreRequest(request: FoodieRequest) {
  latest += 1;
  publish([request, ...requests.filter((r) => r.id !== request.id)]);
}

export function clearRequests() {
  latest += 1;
  publish(NONE);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const current = () => requests;

/** Everyone waiting on an answer from you, kept in step between the feed, the Circle tab and its count. */
export function useFoodieRequests() {
  return useSyncExternalStore(subscribe, current, current);
}
