/** The last feed a person saw, kept on the phone so the feed tab opens instantly. Pure, so tests can load it. */

export const FEED_SNAPSHOT_VERSION = 1;
/** Older than this and the snapshot isn't shown; a fresh load is quick enough at that point anyway. */
export const FEED_SNAPSHOT_MAX_AGE_MS = 12 * 3600_000;
/** Only the first screenful or so is kept. */
export const FEED_SNAPSHOT_POSTS = 10;

export type FeedSnapshot<M, P> = {
  v: number;
  userId: string;
  date: string;
  savedAt: number;
  mine: M[];
  posts: P[];
  friendCount: number;
  circlePosted: number;
};

export function snapshotKey(userId: string) {
  return `feed-snapshot:${userId}`;
}

/** Parses a stored snapshot, or null when it's from another person, another day, too old, or unreadable. */
export function readSnapshot<M, P>(
  raw: string | null,
  userId: string,
  date: string,
  now = Date.now()
): FeedSnapshot<M, P> | null {
  if (!raw) return null;
  try {
    const snap = JSON.parse(raw) as FeedSnapshot<M, P>;
    if (!snap || snap.v !== FEED_SNAPSHOT_VERSION) return null;
    if (snap.userId !== userId || snap.date !== date) return null;
    if (!(now - snap.savedAt < FEED_SNAPSHOT_MAX_AGE_MS) || snap.savedAt > now + 60_000) return null;
    if (!Array.isArray(snap.mine) || !Array.isArray(snap.posts)) return null;
    return snap;
  } catch {
    return null;
  }
}

export function makeSnapshot<M, P>(
  input: Omit<FeedSnapshot<M, P>, 'v' | 'savedAt'>,
  now = Date.now()
): FeedSnapshot<M, P> {
  return { ...input, v: FEED_SNAPSHOT_VERSION, savedAt: now, posts: input.posts.slice(0, FEED_SNAPSHOT_POSTS) };
}
