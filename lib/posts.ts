import { nextMonth } from '@/lib/memories';
import { signPaths } from '@/lib/photos';
import type { PinnedPlace } from '@/lib/places';
import type { Song } from '@/lib/postMetadata';
import { ensurePlace } from '@/lib/recs';
import { supabase } from '@/lib/supabase';
import type { Post, PostWithPhotos } from '@/lib/types';

export async function photosForPosts(posts: Post[]): Promise<PostWithPhotos[]> {
  const urls = await signPaths(posts.flatMap((post) => [post.food_path, post.selfie_path]));
  return posts.map((post) => ({
    ...post,
    foodUrl: urls.get(post.food_path) ?? null,
    selfieUrl: post.selfie_path ? urls.get(post.selfie_path) ?? null : null,
  }));
}

/**
 * Every plate eaten from `from` (inclusive) up to `to` (exclusive), newest day first and, within a
 * day, the latest meal first, so the first plate of a day is the one that fronts it on the calendar.
 */
export async function loadPlateRange(userId: string, from: string, to: string): Promise<PostWithPhotos[]> {
  const posts: Post[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('posts').select('*')
      .eq('user_id', userId).gte('eaten_on', from).lt('eaten_on', to)
      .order('eaten_on', { ascending: false })
      .order('local_hour', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false }).range(offset, offset + pageSize - 1);
    if (error) throw error;
    posts.push(...data);
    if (data.length < pageSize) break;
  }
  return photosForPosts(posts);
}

export function loadPlateMonth(userId: string, month: string): Promise<PostWithPhotos[]> {
  return loadPlateRange(userId, month, nextMonth(month));
}

export type PlateEdit = {
  caption: string | null;
  /** Left out when the location wasn't touched, so the spot the plate counts toward stays put. */
  place?: PinnedPlace | null;
  /** Left out when the song wasn't touched. */
  song?: Song | null;
};

/** Saves a new caption, location or song on one of your own plates and returns the saved row. */
export async function updatePlate(id: string, edit: PlateEdit): Promise<Post> {
  const changes: Partial<Post> = { caption: edit.caption?.trim() || null };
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
  const photos = [post.food_path, post.selfie_path].filter(Boolean) as string[];
  const { error: photoError } = await supabase.storage.from('food-posts').remove(photos);
  if (photoError) throw photoError;
  const { data, error } = await supabase.from('posts').delete().eq('id', post.id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('could not delete that plate.');
}
