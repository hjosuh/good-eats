import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { RATE_AFTER_PLATES, timeToAskForRating } from '@/lib/rateTiming';
import { supabase } from '@/lib/supabase';

type StoreReviewModule = typeof import('expo-store-review');

/** Kept per phone, not per account, because the rating belongs to whoever's Apple account is on it. */
const KEY = 'goodeats.rateUs.askedAt';

// iPhone only. Android builds leave the module out (package.json, expo.autolinking) because the app isn't on Google
// Play, and adding it would cut Android phones off from over-the-air updates. Builds before 1.0.1 (38) don't have it.
function loadStoreReview(): StoreReviewModule | null {
  try {
    if (Platform.OS !== 'ios' || !requireOptionalNativeModule('ExpoStoreReview')) return null;
    return require('expo-store-review') as StoreReviewModule;
  } catch {
    return null;
  }
}

/**
 * Shows Apple's rating popup when it's due: from the third plate, then at most every three months. Apple has the last
 * word on whether it appears, never says whether it did, and never shows it in TestFlight.
 */
export async function askForRatingIfDue(userId: string): Promise<void> {
  const review = loadStoreReview();
  if (!review) return;
  try {
    if (!(await review.isAvailableAsync())) return;
    const saved = await AsyncStorage.getItem(KEY);
    const lastAsked = saved === null ? null : Number(saved);
    // Most plates come between asks, so skip counting them when it's too soon anyway.
    if (!timeToAskForRating(RATE_AFTER_PLATES, lastAsked, Date.now())) return;
    const { count, error } = await supabase
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (error || !timeToAskForRating(count ?? 0, lastAsked, Date.now())) return;
    if (AppState.currentState !== 'active') return;
    await review.requestReview();
    await AsyncStorage.setItem(KEY, String(Date.now()));
  } catch (err) {
    console.warn('Could not ask for a rating:', err);
  }
}
