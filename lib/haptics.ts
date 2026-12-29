import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { CELEBRATE, KNOCK, SLICE, playBeats, type Beat } from '@/lib/hapticPatterns';

const OFF_KEY = 'goodeats.haptics.off';

export const hapticsSupported = Platform.OS !== 'web';

let on = true;
let chosen = false;
let count = 0;
const listeners = new Set<() => void>();

function apply(next: boolean) {
  on = next;
  listeners.forEach((listener) => listener());
}

if (hapticsSupported) {
  AsyncStorage.getItem(OFF_KEY)
    .then((off) => {
      // A choice made while this was loading wins.
      if (off && !chosen) apply(false);
    })
    .catch(() => undefined);
}

function setHapticsOn(next: boolean) {
  chosen = true;
  apply(next);
  (next ? AsyncStorage.removeItem(OFF_KEY) : AsyncStorage.setItem(OFF_KEY, '1')).catch(() => undefined);
}

/** The haptics switch in Settings, remembered on this phone. */
export function useHapticsSetting(): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => on,
    () => on
  );
  return [value, setHapticsOn];
}

function safe(fn: () => Promise<void>) {
  count += 1;
  if (!hapticsSupported || !on) return;
  fn().catch(() => {});
}

const impact = (style: Haptics.ImpactFeedbackStyle) => () => safe(() => Haptics.impactAsync(style));

const touches = {
  soft: impact(Haptics.ImpactFeedbackStyle.Soft),
  tick: () => safe(() => Haptics.selectionAsync()),
  tap: impact(Haptics.ImpactFeedbackStyle.Medium),
  pop: impact(Haptics.ImpactFeedbackStyle.Rigid),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
};

const play = (beats: readonly Beat[]) => playBeats(beats, (touch) => touches[touch]());

/**
 * Haptics map to physical intent only. Never fire on mount, scroll or refresh; the tour and the pins
 * on wrapped's globe are the exceptions, where they land with what's drawn.
 * - soft: something light settled, or a button with nothing else to say
 * - tick: a discrete choice changed (tab, segmented control, nudge preset)
 * - tap: a physical action landed (shutter, selfie swap, camera flip)
 * - pop: a playful hit (a reaction, a whole-number score)
 * - knock: a nudge went out
 * - success / error: an async result the user is waiting on
 * - celebrate: a plate is up
 * - slice: a photo is cut in two
 */
export const buzz = {
  ...touches,
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  knock: () => play(KNOCK),
  celebrate: () => play(CELEBRATE),
  slice: () => play(SLICE),
  play,
};

/** Runs a press handler, and gives a soft touch if the handler had none of its own. */
export function withTouch(run: () => void) {
  const before = count;
  run();
  if (count === before) buzz.soft();
}
