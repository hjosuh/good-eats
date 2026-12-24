import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { thumbPath } from '@/lib/imageSource';
import { signPaths } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import { prepareThumb, uploadPrepared } from '@/lib/upload';

/** Plates handled each time the app opens, so nobody downloads their whole history at once. */
const PER_LAUNCH = 15;
const doneKey = (userId: string) => `goodeats.thumbsDone.${userId}`;
let running = false;

/**
 * Makes the small copy that plates from before there were small copies don't have, so grids stop loading their full
 * photos. Only your own plates, a few per launch, until none are left. Failures wait for the next launch.
 */
export async function backfillThumbs(userId: string) {
  if (running) return;
  running = true;
  try {
    if (await AsyncStorage.getItem(doneKey(userId))) return;
    const { data, error } = await supabase
      .from('posts')
      .select('food_path')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1000);
    if (error) throw error;
    const paths = (data ?? []).map((row) => row.food_path as string);
    const have = await signPaths(paths.map(thumbPath));
    const missing = paths.filter((path) => !have.has(thumbPath(path)));
    const batch = missing.slice(0, PER_LAUNCH);
    const urls = await signPaths(batch);
    for (const path of batch) {
      const url = urls.get(path);
      if (!url) continue;
      const file = new File(Paths.cache, `thumb-${path.replace(/\W+/g, '-')}.jpg`);
      try {
        await File.downloadFileAsync(url, file, { idempotent: true });
        const thumb = await prepareThumb(file.uri);
        if (thumb) await uploadPrepared(thumbPath(path), thumb, 'food-posts', true);
      } finally {
        if (file.exists) file.delete();
      }
    }
    if (!missing.length) await AsyncStorage.setItem(doneKey(userId), '1');
  } catch (err) {
    console.warn('Could not make small copies of older plates:', err);
  } finally {
    running = false;
  }
}
