import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import type { Beat } from '@/lib/hapticPatterns';
import { buzz } from '@/lib/haptics';

const SPRING = { damping: 13, stiffness: 190, mass: 0.8 };

/** Whether a drawing's page is the one on screen. Drawings stay mounted once reached. */
export const OnScreen = createContext(true);

/** Hides a drawing, or part of one, from screen readers. */
export const decorative = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/**
 * Plays touches in time with a drawing, dropping the ones still to come when its page leaves the screen. When motion
 * is reduced only the immediate ones play, since nothing moves for the rest to land with.
 */
export function usePlay() {
  const still = useReducedMotion();
  const onScreen = useContext(OnScreen);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => (onScreen ? () => stop.current?.() : undefined), [onScreen]);
  return useCallback(
    (beats: readonly Beat[]) => {
      stop.current?.();
      stop.current = buzz.play(still ? beats.filter(([at]) => at <= 0) : beats);
    },
    [still]
  );
}

/** Plays touches as a drawing first arrives. */
export function useBeats(beats: readonly Beat[]) {
  const play = usePlay();
  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    play(beats);
  }, [play, beats]);
}

/** Springs its children in from an offset. With `show`, it waits for that to turn true. */
export function Land({
  children,
  show = true,
  delay = 0,
  dx = 0,
  dy = 18,
  from = 0.9,
  style,
}: {
  children: ReactNode;
  show?: boolean;
  delay?: number;
  dx?: number;
  dy?: number;
  /** Scale it starts at. */
  from?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = show ? withDelay(delay, withSpring(1, SPRING)) : withTiming(0, { duration: 120 });
  }, [show, delay, p]);
  const moving = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.5], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: (1 - p.value) * dx },
      { translateY: (1 - p.value) * dy },
      { scale: from + (1 - from) * p.value },
    ],
  }));
  return <Animated.View style={[style, moving]}>{children}</Animated.View>;
}

/** A bump each time `run` goes up. */
export function Bump({ run, children, style }: { run: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (run) scale.value = withSequence(withTiming(1.22, { duration: 90 }), withSpring(1, SPRING));
  }, [run, scale]);
  const bumping = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={[style, bumping]}>{children}</Animated.View>;
}

/** A slow ring around the thing to touch. */
export function Pulse({ size, color, on }: { size: number; color: string; on: boolean }) {
  const still = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = 0;
    if (on && !still) p.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }), -1);
  }, [on, still, p]);
  const ring = useAnimatedStyle(() => ({
    opacity: on && !still ? 0.5 * (1 - p.value) : 0,
    transform: [{ scale: 1 + p.value * 0.55 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: color },
        ring,
      ]}
    />
  );
}

/** Emoji thrown outward from the middle of the parent each time `run` goes up. */
export function Burst({ run, emoji, reach = 110 }: { run: number; emoji: string[]; reach?: number }) {
  const p = useSharedValue(1);
  useEffect(() => {
    if (!run) return;
    p.value = 0;
    p.value = withTiming(1, { duration: 950, easing: Easing.out(Easing.cubic) });
  }, [run, p]);
  return (
    <View pointerEvents="none" style={styles.burst}>
      {run
        ? emoji.map((e, i) => (
            <Flying key={`${e}${i}`} p={p} angle={(i / emoji.length) * Math.PI * 2 - Math.PI / 2} reach={reach * (i % 2 ? 0.78 : 1)}>
              {e}
            </Flying>
          ))
        : null}
    </View>
  );
}

function Flying({ p, angle, reach, children }: { p: SharedValue<number>; angle: number; reach: number; children: string }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.08, 0.6, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: Math.cos(angle) * reach * p.value },
      { translateY: Math.sin(angle) * reach * p.value + 26 * p.value * p.value },
      { scale: interpolate(p.value, [0, 0.3, 1], [0.4, 1, 0.8]) },
    ],
  }));
  return <Animated.Text {...decorative} style={[styles.flying as TextStyle, style]}>{children}</Animated.Text>;
}

export function Emoji({ size, children }: { size: number; children: string }) {
  return (
    <Text {...decorative} allowFontScaling={false} style={{ fontSize: size, lineHeight: Math.round(size * 1.25) }}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  burst: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  flying: { position: 'absolute', fontSize: 28 },
});
