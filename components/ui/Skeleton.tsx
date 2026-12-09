import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { makeStyles } from '@/contexts/ThemeContext';

/**
 * Wraps a group of `Bone`s in a single soft pulse so every block breathes in sync,
 * the way feeds hint at the shape of what is coming instead of spinning.
 */
export function Skeleton({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [pulse, reduceMotion]);

  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View
      style={[style, animated]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="loading"
      pointerEvents="none"
    >
      {children}
    </Animated.View>
  );
}

type BoneProps = {
  w?: DimensionValue;
  h?: DimensionValue;
  /** Width / height ratio; replaces `h` so photo placeholders keep the real photo shape. */
  aspect?: number;
  /** Corner radius; pass half the size for a circle. */
  r?: number;
  style?: StyleProp<ViewStyle>;
};

export function Bone({ w = '100%', h = 12, aspect, r = 6, style }: BoneProps) {
  const styles = useStyles();
  const size = aspect ? { width: w, aspectRatio: aspect } : { width: w, height: h };
  return <View style={[styles.bone, size, { borderRadius: r }, style]} />;
}

const useStyles = makeStyles((c) => ({
  bone: { backgroundColor: c.skeleton },
}));
