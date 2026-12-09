import { PlaceSearch } from '../modules/place-search';
import {
  appleSpots,
  byCenter,
  overpassQuery,
  overpassSpots,
  parsePlaces,
  photonLanguage,
  placeAt,
  type PinnedPlace,
  type PlaceHit,
  type Point,
  type Spot,
} from './places';
import { boxKey, createPlaceCache, reverseKey, searchKey } from './placeCache';
import { authStorage } from './storage';

// Photon is a free OpenStreetMap geocoder. Its public instance is for light, fair use; swap this host to
// move to a self-hosted Photon (or another service that answers in the same GeoJSON shape).
const PHOTON = 'https://photon.komoot.io';
// Dense blocks are crowded with unnamed buildings, so the few nearest features can all be nameless.
const REVERSE_LIMIT = 20;
// The public instance can take ten seconds or more when it's busy, and a stalled request would otherwise
// never finish, so each one gives up after this long.
const PHOTON_TIMEOUT_MS = 15000;
const SHOWN = 10;
// Photon mixes near and famous results, so ask for extra and pick out the nearest matches ourselves.
const NEARBY_LIMIT = 20;
// A wide pull toward the person: it keeps a country named like the search ("china") out of the results,
// yet a place across the region ("fenway park") still turns up.
const NEARBY_BIAS = '&zoom=13&location_bias_scale=0.1';
// Apple Maps looks up each suggestion separately and limits searches per minute, so only take the best few.
const APPLE_LIMIT = 6;
// Overpass answers "which places to eat are in this box" for Android and the web, where Apple Maps isn't
// available. Both are public instances for fair use; the second is tried when the first is busy.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const SPOTS_LIMIT = 200;
// Android's default client identifies as "okhttp", which Photon refuses (403), and both services ask apps to
// name themselves.
const HEADERS = { 'User-Agent': 'GoodEats/1.0 (+https://hourzn.github.io/good-eats-policy/)' };

const DAY_MS = 24 * 60 * 60 * 1000;

/** A place cache kept on the phone, so lookups around someone's usual spots survive the app closing. */
function savedCache<T>(name: string, ttlMs: number, max: number) {
  const cache = createPlaceCache<T>({ ttlMs, max });
  const storageKey = `good-eats:place-cache:${name}:v1`;
  let loaded: Promise<void> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const load = () =>
    (loaded ??= authStorage
      .getItem(storageKey)
      .then((raw) => {
        if (raw) cache.load(JSON.parse(raw));
      })
      .catch(() => {}));
  return {
    async get(key: string): Promise<T | undefined> {
      await load();
      return cache.get(key);
    },
    set(key: string, value: T) {
      cache.set(key, value);
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = null;
        load()
          .then(() => authStorage.setItem(storageKey, JSON.stringify(cache.entries())))
          .catch(() => {});
      }, 1000);
    },
  };
}

// Names and addresses change slowly; which places are open in an area changes a little faster.
const searchCache = savedCache<PlaceHit[]>('search', 7 * DAY_MS, 120);
const reverseCache = savedCache<PinnedPlace>('reverse', 30 * DAY_MS, 300);
const spotsCache = savedCache<Spot[]>('spots', 2 * DAY_MS, 12);

/** Credit for the place search, under its results. */
export const SEARCH_CREDIT = PlaceSearch
  ? 'search by apple maps & photon · © OpenStreetMap contributors'
  : 'search by photon · © OpenStreetMap contributors';

export function deviceLocale(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) stop();
  else signal?.addEventListener('abort', stop);
  const timer = setTimeout(stop, PHOTON_TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: HEADERS, signal: controller.signal });
    if (!response.ok) throw new Error('place search is unavailable right now.');
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('place search is unavailable right now.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/** Apple Maps' results on iPhone: it knows places OpenStreetMap is missing. Empty anywhere else. */
async function appleSearch(query: string, near: Point | null): Promise<unknown[]> {
  if (!PlaceSearch) return [];
  try {
    return await PlaceSearch.search(query, near?.lat ?? null, near?.lng ?? null, APPLE_LIMIT);
  } catch {
    return [];
  }
}

/**
 * Finds places matching a name or address, closest to `near` first when it's known. On iPhone, Apple Maps and
 * OpenStreetMap are asked together and their answers merged; either one alone is still enough. Apple Maps
 * usually answers first, so `onEarly` gets its places to show while OpenStreetMap is still on its way.
 */
export async function searchPlaces(
  term: string,
  near: Point | null,
  signal?: AbortSignal,
  onEarly?: (places: PlaceHit[]) => void
): Promise<PlaceHit[]> {
  const query = term.trim();
  if (!query) return [];
  const nearby = near
    ? `&limit=${NEARBY_LIMIT}&lat=${near.lat.toFixed(5)}&lon=${near.lng.toFixed(5)}${NEARBY_BIAS}`
    : `&limit=${SHOWN}`;
  const lang = photonLanguage(deviceLocale());
  const url = `${PHOTON}/api/?q=${encodeURIComponent(query)}&lang=${lang}${nearby}`;
  const cacheKey = searchKey(query, near, lang);
  const cached = await searchCache.get(cacheKey);
  if (signal?.aborted) throw new Error('place search was cancelled.');
  if (cached) return cached;
  let osmDone = false;
  const fromApple = appleSearch(query, near).then((apple) => {
    if (onEarly && !osmDone && !signal?.aborted && apple.length) {
      onEarly(parsePlaces(null, { query, near, apple }).slice(0, SHOWN));
    }
    return apple;
  });
  const [osm, apple] = await Promise.all([
    getJson(url, signal).then(
      (body) => ({ body, error: null }),
      (error: unknown) => ({ body: null, error })
    ).finally(() => {
      osmDone = true;
    }),
    fromApple,
  ]);
  if (signal?.aborted) throw new Error('place search was cancelled.');
  if (osm.error && !apple.length) throw osm.error;
  const places = parsePlaces(osm.body, { query, near, apple }).slice(0, SHOWN);
  // Only complete answers are kept: an Apple-only list after OpenStreetMap timed out is worth asking again.
  if (!osm.error) searchCache.set(cacheKey, places);
  return places;
}

async function overpass(query: string, signal?: AbortSignal): Promise<unknown> {
  let failure: unknown = null;
  for (const host of OVERPASS) {
    try {
      const response = await fetch(host, {
        method: 'POST',
        headers: { ...HEADERS, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal,
      });
      if (response.ok) return await response.json();
      failure = new Error('spots are unavailable right now.');
    } catch (error) {
      if (signal?.aborted) throw error;
      failure = error;
    }
  }
  throw failure;
}

/**
 * Every place to eat inside a map box, rated or not, nearest the middle first: from Apple Maps on iPhone,
 * from OpenStreetMap (through Overpass) elsewhere or when Apple Maps can't be reached.
 */
export async function nearbySpots(
  box: { south: number; west: number; north: number; east: number },
  signal?: AbortSignal
): Promise<Spot[]> {
  const cacheKey = boxKey(box);
  const cached = await spotsCache.get(cacheKey);
  if (signal?.aborted) throw new Error('spot search was cancelled.');
  if (cached) return cached;
  const spots = await findSpots(box, signal);
  if (spots.length) spotsCache.set(cacheKey, spots);
  return spots;
}

async function findSpots(
  box: { south: number; west: number; north: number; east: number },
  signal?: AbortSignal
): Promise<Spot[]> {
  if (PlaceSearch) {
    try {
      const found = await PlaceSearch.nearby(box.south, box.west, box.north, box.east, SPOTS_LIMIT);
      if (signal?.aborted) throw new Error('spot search was cancelled.');
      const spots = appleSpots(found);
      // Before iOS 18 Apple gives no ids to rate places by, so OpenStreetMap's spots serve instead.
      if (spots.length || !found.length) return spots;
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return byCenter(overpassSpots(await overpass(overpassQuery(box, SPOTS_LIMIT), signal)), box).slice(0, SPOTS_LIMIT);
}

/** Names the spot at a point: the venue that was tapped, else its street. Never throws for "nothing here". */
export async function reversePlace(point: Point, signal?: AbortSignal): Promise<PinnedPlace> {
  const lang = photonLanguage(deviceLocale());
  const cacheKey = reverseKey(point, lang);
  const cached = await reverseCache.get(cacheKey);
  if (signal?.aborted) throw new Error('place search was cancelled.');
  // A venue keeps its own spot; a street answer stays exactly where this pin was dropped.
  if (cached) return cached.ref ? cached : { ...cached, lat: point.lat, lng: point.lng };
  const url =
    `${PHOTON}/reverse?lon=${point.lng.toFixed(6)}&lat=${point.lat.toFixed(6)}` +
    `&limit=${REVERSE_LIMIT}&radius=0.2&lang=${lang}`;
  const place = placeAt(await getJson(url, signal), point);
  reverseCache.set(cacheKey, place);
  return place;
}
