import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { readBytes } from '@/lib/readBytes';
import { supabase } from '@/lib/supabase';

const MAX_WIDTH = 1440;

export type Shot = { uri: string; width?: number };

async function toJpeg({ uri, width }: Shot) {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    if (width && width > MAX_WIDTH) ctx.resize({ width: MAX_WIDTH });
    const image = await ctx.renderAsync();
    const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
    return saved.uri;
  } catch {
    return uri;
  }
}

/**
 * Uploads raw bytes, not a Blob: storage-js wraps Blobs in multipart FormData and drops
 * `contentType`, which the bucket then rejects as text/plain.
 */
export async function uploadJpeg(
  path: string,
  shot: Shot,
  bucket: 'food-posts' | 'post-reactions' | 'review-photos' = 'food-posts'
) {
  const body = await readBytes(await toJpeg(shot));
  const { error } = await supabase.storage.from(bucket).upload(path, body, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (error) throw error;
  return path;
}
