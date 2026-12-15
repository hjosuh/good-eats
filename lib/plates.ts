import { FunctionsHttpError } from '@supabase/supabase-js';
import type { PinnedPlace } from '@/lib/places';
import type { Song } from '@/lib/postMetadata';
import { ensurePlace, type MiniProfile } from '@/lib/recs';
import { supabase } from '@/lib/supabase';
import type { Post, PostTag } from '@/lib/types';

/** The parts of your own plate you can change after posting. `undefined` leaves a part as it is. */
export type PlateEdit = {
  caption?: string | null;
  place?: PinnedPlace | null;
  song?: Song | null;
};

type PlatePatch = Partial<
  Pick<
    Post,
    | 'caption'
    | 'location_name'
    | 'location_lat'
    | 'location_lng'
    | 'location_address'
    | 'place_id'
    | 'apple_music_url'
    | 'apple_music_title'
    | 'apple_music_artist'
    | 'apple_music_artwork_url'
  >
>;

/** Turns an edit into the columns it changes. Location and song columns always change together. */
export function platePatch(edit: PlateEdit, placeId: string | null = null): PlatePatch {
  const patch: PlatePatch = {};
  if (edit.caption !== undefined) {
    const text = (edit.caption ?? '').trim().slice(0, 140);
    patch.caption = text || null;
  }
  if (edit.place !== undefined) {
    patch.location_name = edit.place?.name ?? null;
    patch.location_lat = edit.place?.lat ?? null;
    patch.location_lng = edit.place?.lng ?? null;
    patch.location_address = edit.place?.address ?? null;
    patch.place_id = edit.place ? placeId : null;
  }
  if (edit.song !== undefined) {
    patch.apple_music_url = edit.song?.url ?? null;
    patch.apple_music_title = edit.song?.title ?? null;
    patch.apple_music_artist = edit.song?.artist ?? null;
    patch.apple_music_artwork_url = edit.song?.artworkUrl ?? null;
  }
  return patch;
}

/** Saves an edit to your own plate and returns the changed columns. */
export async function updatePlate(postId: string, edit: PlateEdit): Promise<PlatePatch> {
  let placeId: string | null = null;
  if (edit.place?.ref) {
    try {
      placeId = await ensurePlace(edit.place);
    } catch (err) {
      console.warn('Could not link the spot:', err);
    }
  }
  const patch = platePatch(edit, placeId);
  if (!Object.keys(patch).length) return patch;
  const { data, error } = await supabase.from('posts').update(patch).eq('id', postId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error("this plate isn't yours to change.");
  return patch;
}

/**
 * Deletes your own plate with its photos. The delete-plate function also clears reaction selfies other people
 * left on it; if that function can't be reached, the plate and your own photos are still removed here.
 */
export async function deletePlate(post: Pick<Post, 'id' | 'food_path' | 'selfie_path'>) {
  const { error } = await supabase.functions.invoke('delete-plate', { body: { post_id: post.id } });
  if (!error) return;
  if (error instanceof FunctionsHttpError) {
    const status = error.context instanceof Response ? error.context.status : 0;
    // 404 means the plate is already gone or isn't yours (or the function isn't deployed): fall through and
    // let the database decide, since it only ever deletes your own rows.
    if (status && status !== 404 && status < 500) throw error;
  }
  // Without the function, clear the reaction selfies foodies left on it first: you're allowed to as the plate's owner.
  const { data: reactions } = await supabase
    .from('post_reactions')
    .select('photo_path')
    .eq('post_id', post.id)
    .not('photo_path', 'is', null);
  const reactionPhotos = (reactions ?? []).map((r) => r.photo_path as string | null).filter((p): p is string => !!p);
  if (reactionPhotos.length) {
    const { error: selfieError } = await supabase.storage.from('post-reactions').remove(reactionPhotos);
    if (selfieError) console.warn('Could not remove reaction selfies:', selfieError.message);
  }
  const { error: rowError } = await supabase.from('posts').delete().eq('id', post.id);
  if (rowError) throw rowError;
  const photos = [post.food_path, post.selfie_path].filter((p): p is string => !!p);
  if (photos.length) {
    const { error: fileError } = await supabase.storage.from('food-posts').remove(photos);
    if (fileError) console.warn('Could not remove plate photos:', fileError.message);
  }
}

/**
 * Sets who you ate with on your own plate: drops the tags you unticked first (so the 10-tag cap counts the new set),
 * then adds the new ones, who each get a push. Returns the plate's tags as they now stand.
 */
export async function setPlateTags(postId: string, current: PostTag[], next: MiniProfile[]): Promise<PostTag[]> {
  const keep = new Set(next.map((person) => person.id));
  const had = new Set(current.map((tag) => tag.user_id));
  const removed = current.filter((tag) => !keep.has(tag.user_id)).map((tag) => tag.user_id);
  const added = next.filter((person) => !had.has(person.id));
  if (removed.length) {
    const { error } = await supabase.from('post_tags').delete().eq('post_id', postId).in('user_id', removed);
    if (error) throw error;
  }
  if (added.length) {
    const { error } = await supabase
      .from('post_tags')
      .insert(added.map((person) => ({ post_id: postId, user_id: person.id })));
    if (error) throw error;
  }
  return next.map((person) => ({
    user_id: person.id,
    profiles: { username: person.username, display_name: person.display_name },
  }));
}

/** Takes you off a plate a foodie tagged you on. */
export async function leavePlateTag(postId: string, userId: string) {
  const { error } = await supabase.from('post_tags').delete().eq('post_id', postId).eq('user_id', userId);
  if (error) throw error;
}
