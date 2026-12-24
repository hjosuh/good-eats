import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { readBytes } from '@/lib/readBytes';
import { supabase } from '@/lib/supabase';

// Plates fill a phone's width at most (about 1170–1290 px on today's iPhones), so 1080 px looks the same and is about
// half the bytes of 1440, for both storage (1 GB on the free plan) and egress.
const MAX_WIDTH = 1080;
const THUMB_WIDTH = 360;

export type Shot = { uri: string; width?: number };
export type Bucket = 'food-posts' | 'post-reactions' | 'review-photos';

/**
 * Resizes a photo to at most 1080 px wide and saves it as a JPEG; returns the new file's uri. Throws if it can't:
 * the original may carry where it was taken, so it's never uploaded in the new file's place.
 */
export async function prepareJpeg({ uri, width }: Shot) {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    if (width && width > MAX_WIDTH) ctx.resize({ width: MAX_WIDTH });
    const image = await ctx.renderAsync();
    const saved = await image.saveAsync({ compress: 0.78, format: SaveFormat.JPEG });
    return saved.uri;
  } catch (err) {
    console.warn('Could not prepare a photo:', err);
    throw new Error('could not get that photo ready. try again or pick another one.');
  }
}

/** A 360 px copy for calendar and memory grids (about 25 KB instead of about 250 KB). Null if it can't be made. */
export async function prepareThumb(uri: string): Promise<string | null> {
  try {
    const image = await ImageManipulator.manipulate(uri).resize({ width: THUMB_WIDTH }).renderAsync();
    const saved = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    return saved.uri;
  } catch {
    return null;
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
