import { Platform } from 'react-native';
import { Image } from 'expo-image';
import { signedSource } from '@/lib/imageSource';

/** Photos already on their way or on the phone, by the file they name rather than the signed URL. */
const requested = new Set<string>();
let queue: Promise<void> = Promise.resolve();

/**
 * Puts photos in the disk cache before they're on screen, one at a time so they don't hold up the one being looked
 * at. `Image.prefetch` can't take a cache key and would file them under this session's signed URL, so each would be
 * downloaded again when shown; `loadAsync` keeps the key. The decoded copy is let go straight away.
 */
export function prefetchPhotos(urls: (string | null | undefined)[]) {
  if (Platform.OS === 'web') return;
  for (const url of urls) {
    if (!url) continue;
    const source = signedSource(url);
    if (requested.has(source.cacheKey)) continue;
    requested.add(source.cacheKey);
    queue = queue.then(async () => {
      try {
        (await Image.loadAsync(source)).release();
      } catch {
        requested.delete(source.cacheKey);
      }
    });
  }
}
