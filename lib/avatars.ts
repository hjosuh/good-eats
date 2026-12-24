import * as Crypto from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { popPath } from '@/lib/avatarPaths';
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

/** A small JPEG of the picked photo for the cutout page, as a `data:` address. */
export async function photoForCutout(uri: string) {
  const loaded = await ImageManipulator.manipulate(uri).renderAsync();
  const ctx = ImageManipulator.manipulate(loaded);
  if (Math.max(loaded.width, loaded.height) > 1024) {
    ctx.resize(loaded.width >= loaded.height ? { width: 1024 } : { height: 1024 });
  }
  const image = await ctx.renderAsync();
  loaded.release();
  const saved = await image.saveAsync({ compress: 0.9, format: SaveFormat.JPEG, base64: true });
  return `data:image/jpeg;base64,${saved.base64}`;
}

/** WebP keeps the see-through background at about a tenth of the PNG's size. */
export async function popWebp(uri: string) {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  return (await image.saveAsync({ compress: 0.85, format: SaveFormat.WEBP })).uri;
}

async function removeFile(path: string) {
  const pop = popPath(path);
  const { error } = await supabase.storage.from(BUCKET).remove(pop ? [path, pop] : [path]);
  if (error) console.warn('Could not remove old profile photo:', error.message);
}

/** A regular photo, or a pop-out with the plain square that stands in for it at small sizes. */
export type NewAvatar = { uri: string; pop?: string };

/** Center-crops to a square, uploads, points the profile at it, then deletes the previous files. */
export async function setAvatar(userId: string, { uri, pop }: NewAvatar, previous?: string | null) {
  const path = `${userId}/${Crypto.randomUUID()}${pop ? '-pop' : ''}.jpg`;
  const body = await readBytes(await squareJpeg(uri));
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, body, {
    contentType: 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (uploadError) throw uploadError;
  if (pop) {
    const { error: popError } = await supabase.storage.from(BUCKET).upload(popPath(path)!, await readBytes(pop), {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: false,
    });
    if (popError) {
      await removeFile(path);
      throw popError;
    }
  }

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
