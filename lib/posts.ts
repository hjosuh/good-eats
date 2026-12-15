import { nextMonth } from '@/lib/memories';
import { signPaths } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import { POST_TAGS, type Post, type PostWithPhotos } from '@/lib/types';

export async function photosForPosts(posts: Post[]): Promise<PostWithPhotos[]> {
  const urls = await signPaths(posts.flatMap((post) => [post.food_path, post.selfie_path]));
  return posts.map((post) => ({
    ...post,
    foodUrl: urls.get(post.food_path) ?? null,
    selfieUrl: post.selfie_path ? urls.get(post.selfie_path) ?? null : null,
  }));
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
  return photosForPosts(posts);
}

export function loadPlateMonth(userId: string, month: string): Promise<PostWithPhotos[]> {
  return loadPlateRange(userId, month, nextMonth(month));
}
