import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion } from '@/constants/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Scale while pressed; 0.97 for buttons, closer to 1 for large surfaces. */
  pressedScale?: number;
};

/** Pressable with a quick, non-bouncy press-down that runs on the UI thread. */
export function PressableScale({ style, pressedScale = 0.97, onPressIn, onPressOut, disabled, ...rest }: Props) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={(e) => {
        scale.value = withTiming(pressedScale, motion.press);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withTiming(1, motion.release);
        onPressOut?.(e);
      }}
      style={[style, animated]}
      {...rest}
    />
  );
}
