import { nextMonth } from '@/lib/memories';
import { signPaths } from '@/lib/photos';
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

export async function loadPlateMonth(userId: string, month: string): Promise<PostWithPhotos[]> {
  const posts: Post[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('posts').select('*')
      .eq('user_id', userId).gte('eaten_on', month).lt('eaten_on', nextMonth(month))
      .order('eaten_on', { ascending: false }).order('created_at', { ascending: false })
      .order('id', { ascending: false }).range(offset, offset + pageSize - 1);
    if (error) throw error;
    posts.push(...data);
    if (data.length < pageSize) break;
  }
  return photosForPosts(posts);
}
