import type { MiniProfile } from '@/lib/recs';
import { supabase } from '@/lib/supabase';
import type { PostTag } from '@/lib/types';

/**
 * Sets who you ate with on your own plate: drops the tags you unticked first (so the 18-tag cap counts the new set),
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
