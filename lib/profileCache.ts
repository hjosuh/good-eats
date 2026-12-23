import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Profile } from '@/lib/types';

const key = (userId: string) => `goodeats.profile.${userId}`;

/** Your own profile as this phone last saw it, so the app can open without a connection. */
export async function loadCachedProfile(userId: string): Promise<Profile | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(key(userId))) ?? 'null') as Profile | null;
    return saved?.id === userId && typeof saved.username === 'string' ? saved : null;
  } catch {
    return null;
  }
}

export function saveCachedProfile(profile: Profile) {
  AsyncStorage.setItem(key(profile.id), JSON.stringify(profile)).catch(() => {});
}

export function clearCachedProfile(userId: string) {
  return AsyncStorage.removeItem(key(userId)).catch(() => {});
}
