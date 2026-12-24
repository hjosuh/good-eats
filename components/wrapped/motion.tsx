import { useEffect, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { storyInks } from '@/constants/theme';

/*
 * How the yearly wrapped moves. Everything that arrives or changes places uses one curve: quick to start and long to
 * settle, never past where it's going. Springs are kept for what a finger lets go of.
 *
 * Always give a spring its mass and stiffness too. Reanimated's own are 4 and 900, and with a damping meant for a light
 * spring those shake for seconds.
 */
export const GLIDE = Easing.bezier(0.22, 1, 0.36, 1);
/** For something big that starts from rest, like the lid. */
export const SWEEP = Easing.bezier(0.7, 0, 0.2, 1);
/** Comes to rest without swinging. */
export const REST = { mass: 1, stiffness: 180, damping: 25 } as const;
/** Swings past once, barely. */
export const LIVELY = { mass: 1, stiffness: 170, damping: 19 } as const;

/** One slide pushing the last one off. */
export const TURN_MS = 480;
const ARRIVE_MS = 640;
/** When a slide's first part lands, with the page still turning, and the beat between that and each next one. */
const FIRST_MS = 80;
const BEAT_MS = 75;

/** When the part of a slide at `step` starts to move. */
export const beat = (step: number) => FIRST_MS + step * BEAT_MS;

/** Its children glide and fade in as they're first shown. Where motion is reduced they're simply there. */
export function Arrive({
  step,
  delay = step === undefined ? 0 : beat(step),
  dy = 16,
  from = 1,
  duration = ARRIVE_MS,
  style,
  pointerEvents,
  children,
}: {
  /** Its place in the order a slide's parts land. */
  step?: number;
  delay?: number;
  /** How far below its place it starts. */
  dy?: number;
  /** The scale it starts at. */
  from?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: 'none' | 'box-none';
  children: ReactNode;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration, easing: GLIDE }));
    // It arrives once, however its timing changes afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const moving = useAnimatedStyle(() => ({
    // Solid before it stops moving, so nothing is read through it.
    opacity: interpolate(p.value, [0, 0.8], [0, 1], 'clamp'),
    transform: [{ translateY: (1 - p.value) * dy }, { scale: from + (1 - from) * p.value }],
  }));
  return (
    <Animated.View pointerEvents={pointerEvents} style={[style, moving]}>
      {children}
    </Animated.View>
  );
}

/**
 * A slide in the deck. The one coming in pushes across the one leaving, which drifts off slower and dims. Both start
 * from wherever they are, so turning back halfway doesn't jump.
 */
export function Turning({ leaving, direction, first, children }: { leaving: boolean; direction: 1 | -1; first: boolean; children: ReactNode }) {
  const { width } = useWindowDimensions();
  /** In screen widths: 0 is in place. */
  const at = useSharedValue(first ? 0 : direction);
  const dim = useSharedValue(0);
  useEffect(() => {
    const timing = { duration: TURN_MS, easing: GLIDE };
    at.value = withTiming(leaving ? -direction * 0.3 : 0, timing);
    dim.value = withTiming(leaving ? 1 : 0, timing);
  }, [leaving, direction, at, dim]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * width }] }));
  const dimming = useAnimatedStyle(() => ({ opacity: dim.value * 0.35 }));
  return (
    <Animated.View
      pointerEvents={leaving ? 'none' : 'auto'}
      accessibilityElementsHidden={leaving}
      importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}
      style={[StyleSheet.absoluteFill, moving]}
    >
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, dimming]} />
    </Animated.View>
  );
}

/** Slides its children out from the left edge of its box, `width` wide at most, without stretching them. */
export function Unroll({ delay, width, style, children }: { delay: number; width: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration: 800, easing: GLIDE }));
  }, [delay, p]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: (p.value - 1) * width }] }));
  return (
    <View style={[styles.clip, style]}>
      <Animated.View style={[styles.fill, moving]}>{children}</Animated.View>
    </View>
  );
}

/** Fades between shown and hidden, keeping what's inside in place. */
export function Fade({ shown, style, children }: { shown: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const p = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(shown ? 1 : 0, { duration: 260 });
  }, [shown, p]);
  const fading = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: interpolate(p.value, [0, 1], [0.97, 1]) }] }));
  return (
    <Animated.View
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={[style, fading]}
    >
      {children}
    </Animated.View>
  );
}

/** For a color or opacity that only changes when something is picked. */
export const softly = (property: 'opacity' | 'backgroundColor' | 'borderColor') =>
  ({ transitionProperty: property, transitionDuration: 260, transitionTimingFunction: 'ease-out' }) as const;

const styles = StyleSheet.create({
  dim: { backgroundColor: storyInks.photo.bg },
  clip: { overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
});
