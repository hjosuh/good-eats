import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeSnapshot, readSnapshot, snapshotKey, type FeedSnapshot } from '@/lib/feedSnapshot';

export async function loadFeedSnapshot<M, P>(userId: string, date: string): Promise<FeedSnapshot<M, P> | null> {
  try {
    return readSnapshot<M, P>(await AsyncStorage.getItem(snapshotKey(userId)), userId, date);
  } catch {
    return null;
  }
}

export function saveFeedSnapshot<M, P>(input: Omit<FeedSnapshot<M, P>, 'v' | 'savedAt'>) {
  AsyncStorage.setItem(snapshotKey(input.userId), JSON.stringify(makeSnapshot(input))).catch(() => {});
}

/** Forgets the saved feed, on sign out. */
export function clearFeedSnapshot(userId: string) {
  return AsyncStorage.removeItem(snapshotKey(userId)).catch(() => {});
}
