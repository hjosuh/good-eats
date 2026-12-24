import { Alert, AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { dropDraftPhoto, draftPhotoExists, keepDraftPhoto } from '@/lib/draftFiles';
import type { PinnedPlace } from '@/lib/places';
import type { Song } from '@/lib/postMetadata';
import { ensurePlace } from '@/lib/recs';
import { isRetryable, retryDelayMs } from '@/lib/retry';
import { postPhotoPath, supabase } from '@/lib/supabase';
import { missedTagsText, tagEach } from '@/lib/tagEach';
import { thumbPath } from '@/lib/imageSource';
import { prepareThumb, uploadPrepared } from '@/lib/upload';

/**
 * A plate on its way up. Its id is chosen once, so every attempt uploads to the same photo paths (overwriting
 * an earlier partial upload) and inserts the same row (a duplicate means an earlier attempt already landed).
 * That's what keeps retries from leaving stray photos in storage.
 */
export type PlateDraft = {
  id: string;
  userId: string;
  eatenOn: string;
  hour: number | null;
  backdated: boolean;
  /** Local JPEG files, already resized. */
  food: string;
  selfie: string | null;
  caption: string | null;
  /** What they ordered; older queued drafts don't have it. */
  dish?: string | null;
  place: PinnedPlace | null;
  song: Song | null;
  /** Foodies you ate with. */
  tags: string[];
  queuedAt: number;
  attempts: number;
  nextTryAt: number;
  error?: string | null;
};

const KEY = 'goodeats.plateQueue.v1';
let queue: PlateDraft[] = [];
let loaded: Promise<void> | null = null;
let flushing: Promise<void> | null = null;
/** Who's signed in. Only their plates are sent; anyone else's wait on the phone until they're back. */
let owner: string | null = null;
const listeners = new Set<(plates: PlateDraft[]) => void>();
const postedListeners = new Set<(plate: PlateDraft) => void>();

function load() {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      const saved = raw ? (JSON.parse(raw) as PlateDraft[]) : [];
      queue = Array.isArray(saved) ? saved.filter((d) => d && d.id && d.food && draftPhotoExists(d.food)) : [];
    })
    .catch(() => {
      queue = [];
    });
  return loaded;
}

async function save() {
  listeners.forEach((fn) => fn([...queue]));
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(queue));
  } catch (err) {
    console.warn('Could not save waiting plates:', err);
  }
}

/** Uploads the photos and inserts the plate. Safe to repeat: it never makes a second copy of anything. */
async function send(draft: PlateDraft) {
  const foodPath = postPhotoPath(draft.userId, draft.eatenOn, draft.id, 'food');
  const selfiePath = draft.selfie ? postPhotoPath(draft.userId, draft.eatenOn, draft.id, 'selfie') : null;
  const uploaded: string[] = [];
  // The linked spot: posting there counts as having been, so it also leaves your want-to-try list.
  let placeId: string | null = null;
  try {
    await uploadPrepared(foodPath, draft.food, 'food-posts', true);
    uploaded.push(foodPath);
    if (draft.selfie && selfiePath) {
      await uploadPrepared(selfiePath, draft.selfie, 'food-posts', true);
      uploaded.push(selfiePath);
    }
    // Small copies for the calendar and memories. Best effort: without them the grids fall back to the full photo.
    for (const [path, file] of [
      [foodPath, draft.food],
      [selfiePath, draft.selfie],
    ] as const) {
      if (!path || !file) continue;
      try {
        const thumb = await prepareThumb(file);
        if (thumb) {
          await uploadPrepared(thumbPath(path), thumb, 'food-posts', true);
          uploaded.push(thumbPath(path));
        }
      } catch (err) {
        if (isRetryable(err)) throw err;
      }
    }
    if (draft.place?.ref) {
      try {
        placeId = await ensurePlace(draft.place);
      } catch (err) {
        if (isRetryable(err)) throw err;
        console.warn('Could not link the spot:', err);
      }
    }
    const { error } = await supabase.from('posts').insert({
      id: draft.id,
      user_id: draft.userId,
      eaten_on: draft.eatenOn,
      food_path: foodPath,
      selfie_path: selfiePath,
      caption: draft.caption,
      ...(draft.dish ? { dish: draft.dish } : null),
      location_name: draft.place?.name ?? null,
      location_lat: draft.place?.lat ?? null,
      location_lng: draft.place?.lng ?? null,
      location_address: draft.place?.address ?? null,
      apple_music_url: draft.song?.url ?? null,
      apple_music_title: draft.song?.title ?? null,
      apple_music_artist: draft.song?.artist ?? null,
      apple_music_artwork_url: draft.song?.artworkUrl ?? null,
      place_id: placeId,
      local_hour: draft.hour,
      backdated: draft.backdated,
    });
    // 23505: an earlier attempt's insert landed but its answer never arrived.
    if (error && error.code !== '23505') throw error;
  } catch (err) {
    // A refusal will fail the same way next time, so nothing it uploaded should stay behind.
    if (!isRetryable(err) && uploaded.length) {
      await supabase.storage.from('food-posts').remove(uploaded).catch(() => undefined);
    }
    throw err;
  }
  if (draft.tags.length) {
    const missed = await tagEach(
      draft.tags,
      (ids) =>
        supabase.from('post_tags').upsert(
          ids.map((user_id) => ({ post_id: draft.id, user_id })),
          { onConflict: 'post_id,user_id', ignoreDuplicates: true }
        ),
      isRetryable
    );
    // The plate itself is up, so this is a heads-up rather than a failed post.
    if (missed.length) Alert.alert('some tags didn’t go through', missedTagsText(missed.length, draft.tags.length));
  }
  if (placeId) {
    const { error } = await supabase.rpc('set_want', { p_place: placeId, p_want: false });
    if (error) console.warn('Could not clear want to try:', error.message);
  }
}

function forget(draft: PlateDraft) {
  dropDraftPhoto(draft.food);
  dropDraftPhoto(draft.selfie);
}

/**
 * Posts a plate now, or, when there's no connection, keeps it on the phone and posts it as soon as there is.
 * Throws only when the server refuses the plate outright.
 */
export async function postPlate(
  draft: Omit<PlateDraft, 'queuedAt' | 'attempts' | 'nextTryAt'>
): Promise<'posted' | 'queued'> {
  const full: PlateDraft = { ...draft, queuedAt: Date.now(), attempts: 0, nextTryAt: 0 };
  try {
    await send(full);
    postedListeners.forEach((fn) => fn(full));
    return 'posted';
  } catch (err) {
    if (!isRetryable(err) || Platform.OS === 'web') throw err;
  }
  await load();
  const kept: PlateDraft = {
    ...full,
    food: await keepDraftPhoto(full.food, `${full.id}-food.jpg`),
    selfie: full.selfie ? await keepDraftPhoto(full.selfie, `${full.id}-selfie.jpg`) : null,
    attempts: 1,
    nextTryAt: Date.now() + retryDelayMs(0),
    error: null,
  };
  queue = [...queue.filter((d) => d.id !== kept.id), kept];
  await save();
  schedule();
  return 'queued';
}

/** Tries every waiting plate whose turn has come (or all of them, when `force`). */
export function flushPlateQueue(force = false): Promise<void> {
  flushing ??= (async () => {
    await load();
    for (const draft of [...queue]) {
      // A refused plate waits for someone to tap retry (retryQueuedPlate) or discard it.
      if (draft.error || draft.userId !== owner) continue;
      if (!force && draft.nextTryAt > Date.now()) continue;
      try {
        await send(draft);
        queue = queue.filter((d) => d.id !== draft.id);
        forget(draft);
        await save();
        postedListeners.forEach((fn) => fn(draft));
      } catch (err) {
        const retry = isRetryable(err);
        const message = err instanceof Error ? err.message : String((err as { message?: unknown })?.message ?? err);
        queue = queue.map((d) =>
          d.id === draft.id
            ? {
                ...d,
                attempts: d.attempts + 1,
                nextTryAt: Date.now() + retryDelayMs(d.attempts),
                // A refused plate stays put with its reason, so it can be discarded rather than vanish.
                error: retry ? null : message.toLowerCase(),
              }
            : d
        );
        await save();
        if (retry) break; // still offline: the rest would fail too
      }
    }
  })().finally(() => {
    flushing = null;
    schedule();
  });
  return flushing;
}

/** Tries one waiting plate again now, including one the server refused before. */
export async function retryQueuedPlate(id: string) {
  await load();
  queue = queue.map((d) => (d.id === id ? { ...d, error: null, nextTryAt: 0 } : d));
  await save();
  await flushPlateQueue(true);
}

export async function discardQueuedPlate(id: string) {
  await load();
  const draft = queue.find((d) => d.id === id);
  if (!draft) return;
  queue = queue.filter((d) => d.id !== id);
  forget(draft);
  await save();
}

/** Plates still waiting to post for this account, oldest first. */
export async function waitingPlates(userId: string) {
  await load();
  return queue.filter((d) => d.userId === userId);
}

/** Called with the whole waiting list whenever it changes. */
export function onPlateQueue(fn: (plates: PlateDraft[]) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Called once a plate is up, straight away or from the queue. */
export function onPlatePosted(fn: (plate: PlateDraft) => void) {
  postedListeners.add(fn);
  return () => {
    postedListeners.delete(fn);
  };
}

let timer: ReturnType<typeof setTimeout> | null = null;
function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  const pending = queue.filter((d) => !d.error && d.userId === owner);
  if (!pending.length || AppState.currentState !== 'active') return;
  const next = Math.min(...pending.map((d) => d.nextTryAt));
  timer = setTimeout(() => flushPlateQueue(), Math.max(1000, next - Date.now()));
}

let started = false;
/**
 * Retries this person's waiting plates when the app comes back to the front or the phone gets a connection. Call it
 * again when someone else signs in, or with null when nobody is.
 */
export function startPlateQueue(userId: string | null) {
  if (Platform.OS === 'web') return;
  owner = userId;
  if (started) {
    if (owner) flushPlateQueue(true);
    else schedule();
    return;
  }
  if (!owner) return;
  started = true;
  load().then(() => {
    listeners.forEach((fn) => fn([...queue]));
    if (queue.length) flushPlateQueue(true);
  });
  AppState.addEventListener('change', (state) => {
    if (state === 'active' && queue.length) flushPlateQueue(true);
    else schedule();
  });
  try {
    Network.addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false && queue.length) flushPlateQueue(true);
    });
  } catch {
    // Builds without expo-network fall back to app-foreground retries and the timer.
  }
}
