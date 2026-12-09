import { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';

import { brand, motion } from '@/constants/theme';

const MARK = require('../assets/images/splash-icon.png');
/** The same size as `imageWidth` in app.json, so this sits exactly where the native launch screen's mark does. */
const MARK_SIZE = 200;
/** How long `hidden` takes to fade it out; unmount it after this. */
export const SPLASH_FADE_MS = motion.exit;

/**
 * The launch screen drawn by the app. It stands in for the native one where there is none (web), and
 * takes over when starting up runs long, with a quiet spinner so it doesn't look stuck.
 */
export function BrandSplash({ busy = false, hidden = false }: { busy?: boolean; hidden?: boolean }) {
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (hidden) opacity.value = withTiming(0, { duration: SPLASH_FADE_MS });
  }, [hidden, opacity]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[styles.root, fade]}
      pointerEvents={hidden ? 'none' : 'auto'}
      accessible={!hidden}
      accessibilityLabel={busy ? 'good eats, loading' : 'good eats'}
    >
      {hidden ? null : <StatusBar style="light" />}
      <Image source={MARK} style={styles.mark} resizeMode="contain" />
      {busy ? <ActivityIndicator color={brand.onTeal} style={styles.busy} /> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brand.teal,
  },
  mark: {
    width: MARK_SIZE,
    height: MARK_SIZE,
  },
  busy: {
    position: 'absolute',
    bottom: '22%',
  },
});
