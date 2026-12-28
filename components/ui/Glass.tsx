import { useEffect } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
import { PressableScale } from '@/components/ui/PressableScale';
import { makeStyles, useTheme } from '@/contexts/ThemeContext';
import { fonts, glassPane, radii } from '@/constants/theme';
import { withTouch } from '@/lib/haptics';

/** Apple's glass, on iOS 26 and up. Some early 26 versions say they have it and crash, so both are asked. */
const appleGlass = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** The fill of a drawn pane of glass: light from the top left, thinner in the middle. */
export function Pane({ radius }: { radius: number }) {
  const { colors } = useTheme();
  const glass = glassPane(colors);
  return (
    <LinearGradient
      pointerEvents="none"
      colors={glass.fill}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}

export function GlassButton({
  label,
  ios,
  md,
  strong,
  disabled,
  onPress,
}: {
  label: string;
  ios: SFSymbol;
  md: AndroidSymbol;
  /** The one to press: tinted instead of clear. */
  strong?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const ink = strong ? colors.onAccent : colors.text;
  const inner = (
    <View style={styles.inner}>
      <Icon ios={ios} md={md} size={18} color={ink} />
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
    </View>
  );
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => withTouch(onPress)}
      style={[styles.button, !appleGlass && styles.drawn, !appleGlass && strong && styles.strong]}
    >
      {appleGlass ? (
        <GlassView
          glassEffectStyle="regular"
          colorScheme={colors.scheme}
          tintColor={strong ? colors.accent : undefined}
          style={[StyleSheet.absoluteFill, styles.shape]}
        />
      ) : strong ? null : (
        <Pane radius={radii.pill} />
      )}
      {inner}
    </PressableScale>
  );
}

const LIGHTS: { source: ImageSourcePropType; x: number; y: number; size: number; drift: number }[] = [
  { source: require('@/assets/images/glow-teal.png'), x: 0.12, y: 0.2, size: 1.35, drift: 34 },
  { source: require('@/assets/images/glow-butter.png'), x: 0.95, y: 0.3, size: 1.05, drift: -42 },
  { source: require('@/assets/images/glow-tomato.png'), x: 0.72, y: 0.42, size: 0.8, drift: 26 },
  { source: require('@/assets/images/glow-teal.png'), x: 0.3, y: 0.76, size: 1.1, drift: -30 },
];

/** Soft colored lights that drift slowly while `on`. `warm` turns them up. Fills its parent. */
export function Glow({ on, warm }: { on: boolean; warm?: boolean }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const still = useReducedMotion();
  const drift = useSharedValue(0);
  const heat = useSharedValue(0);
  useEffect(() => {
    if (!on || still) {
      drift.value = withTiming(0, { duration: 600 });
      return;
    }
    drift.value = withRepeat(withTiming(1, { duration: 5200, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [on, still, drift]);
  useEffect(() => {
    heat.value = withTiming(warm ? 1 : 0, { duration: 900 });
  }, [warm, heat]);
  const base = colors.scheme === 'dark' ? 0.5 : 0.42;
  const span = Math.min(width, 520);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {LIGHTS.map((light, i) => (
        <Light
          key={i}
          {...light}
          size={light.size * span}
          left={light.x * width}
          top={light.y * height}
          moved={drift}
          heat={heat}
          base={base}
        />
      ))}
    </View>
  );
}

function Light({
  source,
  size,
  left,
  top,
  drift,
  moved,
  heat,
  base,
}: {
  source: ImageSourcePropType;
  size: number;
  left: number;
  top: number;
  drift: number;
  moved: SharedValue<number>;
  heat: SharedValue<number>;
  base: number;
}) {
  const style = useAnimatedStyle(() => ({
    opacity: base + heat.value * 0.22,
    transform: [
      { translateX: moved.value * drift },
      { translateY: moved.value * -drift * 0.7 },
      { scale: 1 + moved.value * 0.08 + heat.value * 0.1 },
    ],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: left - size / 2, top: top - size / 2, width: size, height: size }, style]}>
      <Image source={source} style={{ width: size, height: size }} />
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  button: { height: 52, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  shape: { borderRadius: radii.pill },
  drawn: { borderWidth: 1, borderColor: glassPane(c).button, boxShadow: glassPane(c).rim },
  strong: { backgroundColor: c.accent },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  label: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.2 },
}));
