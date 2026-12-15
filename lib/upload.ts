import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { readBytes } from '@/lib/readBytes';
import { supabase } from '@/lib/supabase';

const MAX_WIDTH = 1440;

export type Shot = { uri: string; width?: number };
export type Bucket = 'food-posts' | 'post-reactions' | 'review-photos';

/** Resizes a photo to at most 1440 px wide and saves it as a JPEG; returns the new file's uri. */
export async function prepareJpeg({ uri, width }: Shot) {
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
 * Uploads an already-prepared JPEG. Raw bytes, not a Blob: storage-js wraps Blobs in multipart FormData and
 * drops `contentType`, which the bucket then rejects as text/plain. `upsert` lets a retry overwrite its own
 * earlier upload at the same path instead of leaving a second copy behind.
 */
export async function uploadPrepared(path: string, uri: string, bucket: Bucket = 'food-posts', upsert = false) {
  const body = await readBytes(uri);
  const { error } = await supabase.storage.from(bucket).upload(path, body, {
    contentType: 'image/jpeg',
    upsert,
  });
  if (error) throw error;
  return path;
}

export async function uploadJpeg(path: string, shot: Shot, bucket: Bucket = 'food-posts') {
  return uploadPrepared(path, await prepareJpeg(shot), bucket);
}
