import * as Crypto from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { readBytes } from '@/lib/readBytes';
import { supabase } from '@/lib/supabase';

const BUCKET = 'avatars';
const SIZE = 512;

/** Public URL for a `profiles.avatar_url` storage path. Each upload gets a new path, so URLs never go stale. */
export function avatarUrl(path?: string | null) {
  if (!path) return null;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

async function squareJpeg(uri: string) {
  const loaded = await ImageManipulator.manipulate(uri).renderAsync();
  const side = Math.min(loaded.width, loaded.height);
  const ctx = ImageManipulator.manipulate(loaded).crop({
    originX: Math.floor((loaded.width - side) / 2),
    originY: Math.floor((loaded.height - side) / 2),
    width: side,
    height: side,
  });
  if (side > SIZE) ctx.resize({ width: SIZE, height: SIZE });
  const image = await ctx.renderAsync();
  loaded.release();
  const saved = await image.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
  return saved.uri;
}

async function removeFile(path: string) {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) console.warn('Could not remove old profile photo:', error.message);
}

/** Center-crops to a square, uploads, points the profile at it, then deletes the previous file. */
export async function setAvatar(userId: string, uri: string, previous?: string | null) {
  const path = `${userId}/${Crypto.randomUUID()}.jpg`;
  const body = await readBytes(await squareJpeg(uri));
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, body, {
    contentType: 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { error } = await supabase.from('profiles').update({ avatar_url: path }).eq('id', userId);
  if (error) {
    await removeFile(path);
    throw error;
  }
  if (previous && previous !== path) await removeFile(previous);
  return path;
}

export async function clearAvatar(userId: string, previous: string) {
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', userId);
  if (error) throw error;
  await removeFile(previous);
}
