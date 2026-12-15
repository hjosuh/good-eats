import { Directory, File, Paths } from 'expo-file-system';

const folder = () => new Directory(Paths.document, 'plate-drafts');

/** Copies a photo out of the cache, which the system may clear, into the app's own documents. */
export async function keepDraftPhoto(uri: string, name: string): Promise<string> {
  const dir = folder();
  dir.create({ idempotent: true, intermediates: true });
  const target = new File(dir, name);
  if (target.exists) target.delete();
  await new File(uri).copy(target);
  return target.uri;
}

export function dropDraftPhoto(uri: string | null | undefined) {
  if (!uri || !uri.includes('/plate-drafts/')) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

export function draftPhotoExists(uri: string) {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}
