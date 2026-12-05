import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

function safe(fn: () => Promise<void>) {
  if (Platform.OS === 'web') return;
  fn().catch(() => {});
}

/**
 * Haptics map to physical intent only. Never fire on mount, scroll or refresh.
 * - tick: a discrete choice changed (tab, segmented control, nudge preset)
 * - tap: a physical action landed (shutter, selfie swap, camera flip)
 * - success / error: an async result the user is waiting on
 */
export const buzz = {
  tick: () => safe(() => Haptics.selectionAsync()),
  tap: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
