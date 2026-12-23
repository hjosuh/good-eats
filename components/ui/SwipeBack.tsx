import { type ReactNode } from 'react';
import { Keyboard, StyleSheet, useWindowDimensions } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { swipesBack } from '@/lib/swipeBack';

const dismissKeyboard = () => Keyboard.dismiss();

/**
 * Swipe left to right anywhere to go back, for full-screen views the system's own back swipe doesn't reach (modals).
 * The view follows the finger and slides away, so give a modal `transparent` to show what's behind it. With `still`
 * it stays put and only `onBack` runs, for a screen that has its own way out.
 */
export function SwipeBack({
  onBack,
  enabled = true,
  still = false,
  children,
}: {
  onBack: () => void;
  enabled?: boolean;
  still?: boolean;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const pan = usePanGesture({
    enabled,
    maxPointers: 1,
    // Past the distance a scroll view needs, so sideways rows and vertical lists still scroll first.
    activeOffsetX: 18,
    failOffsetX: -10,
    failOffsetY: [-14, 14],
    onActivate: () => {
      scheduleOnRN(dismissKeyboard);
    },
    onUpdate: (e) => {
      if (!still) x.value = Math.max(0, e.translationX);
    },
    onDeactivate: (e) => {
      if (e.canceled || !swipesBack(e.translationX, e.velocityX, width)) {
        x.value = withSpring(0, { damping: 24, stiffness: 240, overshootClamping: true });
      } else if (still) {
        scheduleOnRN(onBack);
      } else {
        x.value = withTiming(width, { duration: 180, easing: Easing.out(Easing.cubic) }, (done) => {
          if (done) scheduleOnRN(onBack);
        });
      }
    },
  });
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  // Android modals are separate windows, and gestures only work in them under a root of their own.
  return (
    <GestureHandlerRootView style={styles.fill}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.fill, moving]}>{children}</Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
