import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';

/** Android 11 and newer let an app add photos to the gallery without asking. */
const needsPermission = !(Platform.OS === 'android' && Number(Platform.Version) >= 30);

/** Puts a full-size photo in the phone's photo library. Only asks to add photos, never to read them. */
export async function savePhoto(url: string, name: string): Promise<void> {
  if (needsPermission) {
    const { granted } = await requestPermissionsAsync(true);
    if (!granted) throw new Error("good eats can't add to your photos. allow it in your phone's settings.");
  }
  const file = new File(Paths.cache, name);
  try {
    await File.downloadFileAsync(url, file, { idempotent: true });
    await Asset.create(file.uri);
  } catch (err) {
    // The system's own wording means little to people.
    console.warn('Could not save the photo:', err);
    throw new Error('could not save that photo. check your connection and try again.');
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // The system clears the cache in its own time.
    }
  }
}
