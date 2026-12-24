import * as Crypto from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { popPath } from '@/lib/avatarPaths';
import { readBytes } from '@/lib/readBytes';
import { supabase } from '@/lib/supabase';

const BUCKET = 'avatars';
const SIZE = 512;
/** The uncut photo behind a pop-out, kept so its owner can switch back. Big enough to cut out again well. */
const ORIGINAL_SIZE = 1024;
const ORIGINAL = /-src\.jpg$/;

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

/** The whole photo, no bigger than an original is kept. */
async function wholeJpeg(uri: string, base64 = false) {
  const loaded = await ImageManipulator.manipulate(uri).renderAsync();
  const ctx = ImageManipulator.manipulate(loaded);
  if (Math.max(loaded.width, loaded.height) > ORIGINAL_SIZE) {
    ctx.resize(loaded.width >= loaded.height ? { width: ORIGINAL_SIZE } : { height: ORIGINAL_SIZE });
  }
  const image = await ctx.renderAsync();
  loaded.release();
  return image.saveAsync({ compress: 0.9, format: SaveFormat.JPEG, base64 });
}

/** A small JPEG of the picked photo for the cutout page, as a `data:` address. */
export async function photoForCutout(uri: string) {
  return `data:image/jpeg;base64,${(await wholeJpeg(uri, true)).base64}`;
}

/** The photo turned a quarter to the right. */
export async function quarterTurn(uri: string) {
  const image = await ImageManipulator.manipulate(uri).rotate(90).renderAsync();
  return (await image.saveAsync({ compress: 0.92, format: SaveFormat.JPEG })).uri;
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

async function originals(userId: string) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .list(userId, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw error;
  return data.filter((file) => ORIGINAL.test(file.name)).map((file) => `${userId}/${file.name}`);
}

/** The photo your pop-out was cut from. Its name is random and only you can look it up. */
export async function originalPhoto(userId: string) {
  return avatarUrl((await originals(userId))[0]);
}

async function removeOriginals(userId: string, keep?: string) {
  try {
    const old = (await originals(userId)).filter((path) => path !== keep);
    if (old.length) await supabase.storage.from(BUCKET).remove(old);
  } catch (err) {
    console.warn('Could not remove the old original photo:', err);
  }
}

async function saveOriginal(userId: string, uri: string) {
  const path = `${userId}/${Crypto.randomUUID()}-src.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, await readBytes((await wholeJpeg(uri)).uri), {
    contentType: 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

/** A regular photo, or a pop-out: its plain square for small sizes, the cutout, and the photo it came from. */
export type NewAvatar = { uri: string } | { uri: string; pop: string; original: string };

/** Center-crops to a square, uploads, points the profile at it, then deletes the previous files. */
export async function setAvatar(userId: string, photo: NewAvatar, previous?: string | null) {
  const { uri } = photo;
  const pop = 'pop' in photo ? photo.pop : null;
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
  // The new photo is up by now, so none of the tidying below may fail the save.
  const original =
    'original' in photo
      ? await saveOriginal(userId, photo.original).catch((err) => {
          console.warn('Could not keep the original photo:', err);
          return undefined;
        })
      : undefined;
  await removeOriginals(userId, original);
  if (previous && previous !== path) await removeFile(previous);
  return path;
}

export async function clearAvatar(userId: string, previous: string) {
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', userId);
  if (error) throw error;
  await removeOriginals(userId);
  await removeFile(previous);
}
