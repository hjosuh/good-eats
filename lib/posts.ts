import { nextMonth } from '@/lib/memories';
import { thumbPath } from '@/lib/imageSource';
import { signPaths } from '@/lib/photos';
import type { PinnedPlace } from '@/lib/places';
import type { Song } from '@/lib/postMetadata';
import { ensurePlace } from '@/lib/recs';
import { savePhoto } from '@/lib/savePhoto';
import { supabase } from '@/lib/supabase';
import { POST_TAGS, type Post, type PostWithPhotos } from '@/lib/types';

/** Signs each plate's photos in one request; with `thumbs`, also their small copies for grids. */
export async function photosForPosts(posts: Post[], opts: { thumbs?: boolean } = {}): Promise<PostWithPhotos[]> {
  const paths = posts.flatMap((post) => [post.food_path, post.selfie_path]);
  const thumbs = opts.thumbs ? paths.filter((p): p is string => !!p).map(thumbPath) : [];
  const urls = await signPaths([...paths, ...thumbs]);
  return posts.map((post) => ({
    ...post,
    foodUrl: urls.get(post.food_path) ?? null,
    selfieUrl: post.selfie_path ? urls.get(post.selfie_path) ?? null : null,
    ...(opts.thumbs
      ? {
          foodThumbUrl: urls.get(thumbPath(post.food_path)) ?? null,
          selfieThumbUrl: post.selfie_path ? urls.get(thumbPath(post.selfie_path)) ?? null : null,
        }
      : {}),
  }));
}

export type PlatePhoto = 'food' | 'selfie';

/** Saves the full-size food photo or selfie of a plate to the phone, signing its link again if it has expired. */
export async function savePlatePhoto(post: Post, which: PlatePhoto): Promise<void> {
  const path = which === 'food' ? post.food_path : post.selfie_path;
  const url = path ? (await signPaths([path])).get(path) : null;
  if (!url) throw new Error("that photo isn't available right now.");
  await savePhoto(url, `good-eats-${post.eaten_on}-${which}.jpg`);
}

/** Newest day first; within a day the latest meal first, so a day's first plate fronts it on the calendar. */
export function comparePlates(a: Post, b: Post): number {
  if (a.eaten_on !== b.eaten_on) return a.eaten_on < b.eaten_on ? 1 : -1;
  const hourA = a.local_hour ?? -1;
  const hourB = b.local_hour ?? -1;
  if (hourA !== hourB) return hourB - hourA;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * Every plate eaten from `from` (inclusive) up to `to` (exclusive), newest day first and, within a
 * day, the latest meal first, so the first plate of a day is the one that fronts it on the calendar.
 * Plates a foodie tagged this person in ("ate with") are mixed in, as far as the viewer may see them.
 */
export async function loadPlateRange(userId: string, from: string, to: string): Promise<PostWithPhotos[]> {
  const pageSize = 500;
  const own = async () => {
    const rows: Post[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from('posts').select(`*, ${POST_TAGS}`)
        .eq('user_id', userId).gte('eaten_on', from).lt('eaten_on', to)
        .order('eaten_on', { ascending: false })
        .order('local_hour', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }).range(offset, offset + pageSize - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < pageSize) return rows;
    }
  };
  const [posts, tagged] = await Promise.all([
    own(),
    supabase
      .from('posts')
      .select(`*, profiles:profiles!posts_user_id_fkey(*), ${POST_TAGS}, tagged_in:post_tags!inner(user_id)`)
      .eq('tagged_in.user_id', userId)
      .neq('user_id', userId)
      .gte('eaten_on', from)
      .lt('eaten_on', to)
      .limit(pageSize),
  ]);
  // Tagged plates are a bonus: if they can't load (an older database, say), the person's own still show.
  if (!tagged.error && tagged.data?.length) {
    posts.push(...tagged.data.map(({ tagged_in: _ignored, ...post }) => post as Post));
    posts.sort(comparePlates);
  }
  return photosForPosts(posts, { thumbs: true });
}

export function loadPlateMonth(userId: string, month: string): Promise<PostWithPhotos[]> {
  return loadPlateRange(userId, month, nextMonth(month));
}

/** Whether a plate can no longer be seen: its owner deleted it, or stopped sharing with you. False when we can't tell. */
export async function plateGone(postId: string): Promise<boolean> {
  const { data, error } = await supabase.from('posts').select('id').eq('id', postId).maybeSingle();
  return !error && !data;
}

export type PlateEdit = {
  caption: string | null;
  /** Left out to keep the dish as it is. */
  dish?: string | null;
  /** Left out when the location wasn't touched, so the spot the plate counts toward stays put. */
  place?: PinnedPlace | null;
  /** Left out when the song wasn't touched. */
  song?: Song | null;
};

/** Saves a new caption, location or song on one of your own plates and returns the saved row. */
export async function updatePlate(id: string, edit: PlateEdit): Promise<Post> {
  const changes: Partial<Post> = { caption: edit.caption?.trim() || null };
  if (edit.dish !== undefined) changes.dish = edit.dish?.trim() || null;
  if (edit.place !== undefined) {
    const place = edit.place;
    let placeId: string | null = null;
    if (place?.ref) {
      try {
        placeId = await ensurePlace(place);
      } catch (err) {
        console.warn('Could not link the spot:', err);
      }
    }
    Object.assign(changes, {
      location_name: place?.name ?? null,
      location_lat: place?.lat ?? null,
      location_lng: place?.lng ?? null,
      location_address: place?.address ?? null,
      place_id: placeId,
    });
  }
  if (edit.song !== undefined) {
    const song = edit.song;
    Object.assign(changes, {
      apple_music_url: song?.url ?? null,
      apple_music_title: song?.title ?? null,
      apple_music_artist: song?.artist ?? null,
      apple_music_artwork_url: song?.artworkUrl ?? null,
    });
  }
  const { data, error } = await supabase.from('posts').update(changes).eq('id', id).select('*').single();
  if (error) throw error;
  return data as Post;
}

/**
 * Deletes one of your plates for good: the reaction selfies foodies left on it, its own photos, then the
 * row (comments and reactions go with it). Photos go first so a failure part way leaves a plate that can
 * still be deleted again, never photos nobody can reach.
 */
export async function deletePlate(post: Pick<Post, 'id' | 'food_path' | 'selfie_path'>) {
  const { data: reactions, error: reactionsError } = await supabase
    .from('post_reactions').select('photo_path').eq('post_id', post.id).not('photo_path', 'is', null);
  if (reactionsError) throw reactionsError;
  const reactionPhotos = (reactions ?? []).map((reaction) => reaction.photo_path as string | null).filter(Boolean) as string[];
  if (reactionPhotos.length) {
    const { error } = await supabase.storage.from('post-reactions').remove(reactionPhotos);
    if (error) throw error;
  }
  const photos = ([post.food_path, post.selfie_path].filter(Boolean) as string[]).flatMap((p) => [p, thumbPath(p)]);
  const { error: photoError } = await supabase.storage.from('food-posts').remove(photos);
  if (photoError) throw photoError;
  const { data, error } = await supabase.from('posts').delete().eq('id', post.id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('could not delete that plate.');
}
