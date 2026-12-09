/**
 * Remembers recent place lookups around where someone is, so searching their usual spots, naming a pin on their
 * street or reopening an area they already searched doesn't wait on the map services again.
 */
export type CacheEntry<T> = { at: number; value: T };
export type PlaceCache<T> = {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  /** Saved entries, oldest first. */
  entries(): [string, CacheEntry<T>][];
  load(entries: [string, CacheEntry<T>][]): void;
};

export function createPlaceCache<T>({ ttlMs, max, now = Date.now }: { ttlMs: number; max: number; now?: () => number }): PlaceCache<T> {
  // A Map keeps insertion order, so re-setting a key moves it to the end and the first key is the oldest.
  const store = new Map<string, CacheEntry<T>>();
  const fresh = (entry: CacheEntry<T>) => now() - entry.at < ttlMs;
  function trim() {
    while (store.size > max) store.delete(store.keys().next().value as string);
  }
  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return undefined;
      if (!fresh(entry)) {
        store.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value) {
      store.delete(key);
      store.set(key, { at: now(), value });
      trim();
    },
    entries() {
      return [...store.entries()].filter(([, entry]) => fresh(entry));
    },
    load(saved) {
      for (const [key, entry] of saved) {
        if (store.has(key) || !entry || typeof entry.at !== 'number' || !fresh(entry)) continue;
        store.set(key, entry);
      }
      const sorted = [...store.entries()].sort((a, b) => a[1].at - b[1].at);
      store.clear();
      for (const [key, entry] of sorted) store.set(key, entry);
      trim();
    },
  };
}

type Point = { lat: number; lng: number };

/** Searches from about the same spot (within a hundred metres or so) share results, which are sorted by distance. */
export function searchKey(query: string, near: Point | null, lang: string): string {
  const where = near ? `${near.lat.toFixed(3)},${near.lng.toFixed(3)}` : 'anywhere';
  return `${lang}|${query.trim().toLowerCase().replace(/\s+/g, ' ')}|${where}`;
}

/** Pins dropped within about ten metres of each other are the same spot. */
export function reverseKey(point: Point, lang: string): string {
  return `${lang}|${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;
}

/** Map boxes that match to about a hundred metres on every side are the same area. */
export function boxKey(box: { south: number; west: number; north: number; east: number }): string {
  return [box.south, box.west, box.north, box.east].map((n) => n.toFixed(3)).join(',');
}
