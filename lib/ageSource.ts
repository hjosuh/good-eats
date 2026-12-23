import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { AgeSource } from '@/lib/ageCheck';

/** The phone's age check, or null on the web and in builds made before it was added. */
export function loadAgeSource(): AgeSource | null {
  try {
    if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoAgeRange')) return null;
    return require('expo-age-range') as AgeSource;
  } catch {
    return null;
  }
}
